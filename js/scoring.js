// Grading a child's free writing against a letter.
// The reference is either authored strokes (ordered, directed) or the font skeleton (unordered centre-line points).
import { densify, bounds, nearest, nearestDist, shareWithin, length, isTap } from "./geometry.js";
import { LEVELS, penalises } from "./levels.js";

export const NEAR = 7.5; // default "on the line" distance; each age level sets its own
const WRONG_LETTER = { near: 6, reach: 0.82 };

/**
 * Line the ink up with the reference: position plus per-axis scale (no rotation), refined by a few rounds of
 * iterative closest point. Scale may drift only 0.75–1.33× from the box fit and the aspect ratio only 0.8–1.25×,
 * so a different letter can't be stretched into this one.
 */
export function alignInk(inkPts, refPts) {
  const ib = bounds(inkPts), rb = bounds(refPts);
  const s0 = Math.max(rb.w, rb.h) / Math.max(ib.w, ib.h, 1);
  let sx = s0, sy = s0, tx = rb.cx - ib.cx * s0, ty = rb.cy - ib.cy * s0;
  const src = inkPts.filter((_, i) => i % 2 === 0), dst = refPts.filter((_, i) => i % 2 === 0);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  let cost = 0;
  for (let round = 0; round < 8; round++) {
    const moved = src.map(([x, y]) => [x * sx + tx, y * sy + ty]);
    const pairs = [];
    moved.forEach((q, i) => { const [d, j] = nearest(q, dst); pairs.push([src[i], dst[j], d]); });
    dst.forEach((t) => { const [d, i] = nearest(t, moved); pairs.push([src[i], t, d]); });
    const ds = pairs.map((p) => p[2]).sort((a, b) => a - b);
    cost = ds.reduce((a, b) => a + b, 0) / ds.length;
    const cut = Math.max(5, ds[Math.floor(ds.length * 0.85)]);
    const use = round < 2 ? pairs : pairs.filter((p) => p[2] <= cut);
    const mean = (f) => use.reduce((a, p) => a + f(p), 0) / use.length;
    const ux = mean((p) => p[0][0]), uy = mean((p) => p[0][1]), vx = mean((p) => p[1][0]), vy = mean((p) => p[1][1]);
    const varx = mean((p) => (p[0][0] - ux) ** 2), vary = mean((p) => (p[0][1] - uy) ** 2);
    let nx = varx > 1 ? mean((p) => (p[0][0] - ux) * (p[1][0] - vx)) / varx : sx;
    let ny = vary > 1 ? mean((p) => (p[0][1] - uy) * (p[1][1] - vy)) / vary : sy;
    if (!(nx > 0)) nx = sx; if (!(ny > 0)) ny = sy;
    const g = clamp(Math.sqrt(nx * ny), 0.75 * s0, 1.33 * s0), r = clamp(nx / ny, 0.8, 1.25);
    sx = g * Math.sqrt(r); sy = g / Math.sqrt(r);
    tx = vx - sx * ux; ty = vy - sy * uy;
  }
  const f = ([x, y]) => [x * sx + tx, y * sy + ty];
  f.cost = cost;
  return f;
}

/** Average of each point's error with its neighbours, so a single wobble doesn't light up orange. */
const smooth = (errs, half = 3) => errs.map((_, i) => {
  let s = 0, n = 0;
  for (let k = Math.max(0, i - half); k <= Math.min(errs.length - 1, i + half); k++) { s += errs[k]; n++; }
  return s / n;
});

/**
 * @param ref   { strokes?: number[][][], points: number[][] }  – points = dense reference centre-line
 * @param ink   the child's strokes (0..100 units, box coordinates)
 * @param opts  { level: a LEVELS entry (default "learner"), strict: parent's Strict switch }
 * @returns stars 0–3 plus everything needed to explain the grade on screen.
 */
export function gradeWriting(ref, ink, { strict = false, level = LEVELS.learner } = {}) {
  const near = level.near;
  const raw = ink.map((s) => densify(s));
  const all = raw.flat();
  if (!all.length) return { empty: true, stars: 0 };
  const ib = bounds(all), rb = bounds(ref.points);
  const inkSize = Math.max(ib.w, ib.h), refSize = Math.max(rb.w, rb.h);
  if (inkSize < level.tooSmall) return { tooSmall: true, stars: 0 };

  const fit = alignInk(all, ref.points);
  const fitted = raw.map((s) => s.map(fit));
  const flat = fitted.flat();

  const refErr = smooth(ref.points.map((p) => nearestDist(p, flat)));
  const inkErr = fitted.map((s) => smooth(s.map((p) => nearestDist(p, ref.points))));
  const coverage = refErr.filter((e) => e <= near).length / refErr.length;
  const precision = inkErr.flat().filter((e) => e <= near).length / flat.length;

  const q = Math.min(coverage, precision);
  const [t3, t2, t1] = level.stars;
  let stars = q >= t3 ? 3 : q >= t2 ? 2 : q >= t1 ? 1 : 0;

  // wrong overall proportions (e.g. a squashed circle for a tall letter) caps the grade
  const ar = (b) => Math.max(b.w, 4) / Math.max(b.h, 4);
  const squash = Math.max(ar(ib) / ar(rb), ar(rb) / ar(ib));
  if (squash > level.squashMax) stars = Math.min(stars, 1);

  // with authored strokes we can say *which* line is missing, reversed or out of order
  let missing = -1, reversed = -1, order = null;
  if (ref.strokes) {
    const dense = ref.strokes.map((s) => densify(s));
    const per = dense.map((s) => shareWithin(s, flat, near));
    missing = per.findIndex((c, i) => c < 0.5 && !isTap(ref.strokes[i]));
    if (missing >= 0) stars = Math.min(stars, level.missingCap);
    // which of her strokes drew each letter stroke
    const owner = dense.map((s) => {
      let best = -1, bd = Infinity;
      fitted.forEach((u, j) => { const d = s.reduce((a, p) => a + nearestDist(p, u), 0) / s.length; if (d < bd) { bd = d; best = j; } });
      return bd < 10 ? best : -1;
    });
    reversed = dense.findIndex((s, i) => {
      const j = owner[i];
      if (j < 0 || length(ref.strokes[i]) < 15) return false;
      // compare where the ¼ and ¾ points of the letter's line fall along her line (works for closed loops too)
      const a = nearest(s[Math.floor(s.length / 4)], fitted[j])[1], b = nearest(s[Math.floor((3 * s.length) / 4)], fitted[j])[1];
      return a > b + 2;
    });
    for (let i = 0; i < owner.length && !order; i++)
      for (let k = i + 1; k < owner.length; k++)
        if (owner[i] >= 0 && owner[k] >= 0 && owner[k] < owner[i]) { order = [i, k]; break; }
    const lose = (reversed >= 0 && penalises(level.direction, strict)) || (order && penalises(level.order, strict));
    if (lose && stars > 1) stars -= 1;
  }

  // Wrong letter? Same for every age: a shaky right letter still reaches nearly all of the letter's lines
  // at a tight distance, a different letter doesn't. A line already counted as missed is left out here,
  // so "the right letter minus one line" is judged by the level's own missed-line rule.
  let from = 0, to = 0;
  if (missing >= 0) {
    for (let i = 0; i < missing; i++) from += densify(ref.strokes[i]).length;
    to = from + densify(ref.strokes[missing]).length;
  }
  const rest = refErr.filter((_, i) => i < from || i >= to);
  const reach = rest.filter((e) => e <= WRONG_LETTER.near).length / Math.max(1, rest.length);
  const wrongLetter = reach < WRONG_LETTER.reach;
  if (wrongLetter) stars = Math.min(stars, 1);

  return {
    stars, near, coverage, precision, wrongLetter, squash, missing, reversed, order,
    small: inkSize < 0.4 * refSize,
    fitted, inkErr, refErr,
  };
}

/** Trace mode: does this finger stroke follow the given reference line? */
export function followShare(stroke, refDense, tol) {
  return shareWithin(densify(stroke), refDense, tol);
}
