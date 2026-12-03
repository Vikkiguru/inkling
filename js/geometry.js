// Small polyline toolkit. All shapes live in a 100×100 unit box; a point is [x, y].

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function length(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  return s;
}

/** n points spaced evenly along the polyline. */
export function resample(pts, n) {
  if (!pts.length) return [];
  if (pts.length === 1 || n < 2) return Array.from({ length: Math.max(1, n) }, () => pts[0].slice());
  const total = length(pts);
  if (total === 0) return Array.from({ length: n }, () => pts[0].slice());
  const step = total / (n - 1), out = [pts[0].slice()];
  let carry = 0;
  for (let i = 1; i < pts.length && out.length < n; i++) {
    let a = pts[i - 1];
    const b = pts[i];
    let seg = dist(a, b);
    while (carry + seg >= step && out.length < n) {
      const t = (step - carry) / seg;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      out.push(p);
      a = p; seg = dist(a, b); carry = 0;
    }
    carry += seg;
  }
  while (out.length < n) out.push(pts[pts.length - 1].slice());
  return out;
}

/** Points roughly `step` units apart. */
export const densify = (pts, step = 1.5) =>
  pts.length < 2 ? pts.map((p) => p.slice()) : resample(pts, Math.max(2, Math.ceil(length(pts) / step) + 1));

export function bounds(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

export const centroid = (pts) => [
  pts.reduce((s, p) => s + p[0], 0) / pts.length,
  pts.reduce((s, p) => s + p[1], 0) / pts.length,
];

/** Ramer–Douglas–Peucker: drop points that sit within eps of the line between neighbours. */
export function simplify(pts, eps = 0.6) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b], L = Math.hypot(bx - ax, by - ay) || 1;
    let far = -1, fd = 0;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
      if (d > fd) { fd = d; far = i; }
    }
    if (fd > eps) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Elliptical arc from angle a0 to a1 (degrees; 0 = right, 90 = down). */
export function arc(cx, cy, rx, ry, a0, a1, n = 24) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([+(cx + rx * Math.cos(a)).toFixed(1), +(cy + ry * Math.sin(a)).toFixed(1)]);
  }
  return out;
}

/** Distance from p to the closest point of a set, plus that point's index. */
export function nearest(p, pts) {
  let best = Infinity, bi = -1;
  for (let i = 0; i < pts.length; i++) {
    const dx = p[0] - pts[i][0], dy = p[1] - pts[i][1], d = dx * dx + dy * dy;
    if (d < best) { best = d; bi = i; }
  }
  return [Math.sqrt(best), bi];
}
export const nearestDist = (p, pts) => nearest(p, pts)[0];

/** Share of `pts` lying within `d` of `ref`. */
export const shareWithin = (pts, ref, d) =>
  pts.length ? pts.reduce((n, p) => n + (nearestDist(p, ref) <= d ? 1 : 0), 0) / pts.length : 0;

export const isTap = (stroke) => length(stroke) < 6;
