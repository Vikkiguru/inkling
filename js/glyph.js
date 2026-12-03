// Drawing a letter from its font, and turning it into a centre-line ("skeleton") the app can trace and grade against.

export const FONTS = {
  en: "'Andika', 'Comic Sans MS', sans-serif",
  ta: "'Noto Sans Tamil', sans-serif",
  hi: "'Noto Sans Devanagari', sans-serif",
  mr: "'Noto Sans Devanagari', sans-serif",
  te: "'Noto Sans Telugu', sans-serif",
  kn: "'Noto Sans Kannada', sans-serif",
  ml: "'Noto Sans Malayalam', sans-serif",
};
const WEIGHT = { en: 400, ta: 500, hi: 500, mr: 500, te: 500, kn: 500, ml: 500 };
const FILL = 0.74; // the letter's ink spans 74% of the square

const font = (script, px) => `${WEIGHT[script]} ${px}px ${FONTS[script]}`;

/** Font size and baseline origin that centre the letter's actual ink in an S×S square. */
export function placeGlyph(ctx, ch, script, S) {
  const ref = 200;
  ctx.font = font(script, ref);
  const m = ctx.measureText(ch);
  const left = m.actualBoundingBoxLeft, right = m.actualBoundingBoxRight;
  const up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent;
  const k = Math.min((FILL * S) / Math.max(1, left + right), (FILL * S) / Math.max(1, up + down));
  return { px: ref * k, x: S / 2 - ((right - left) * k) / 2, y: S / 2 + ((up - down) * k) / 2 };
}

export function drawGlyph(ctx, ch, script, S, color) {
  const g = placeGlyph(ctx, ch, script, S);
  ctx.save();
  ctx.font = font(script, g.px);
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  ctx.fillText(ch, g.x, g.y);
  ctx.restore();
}

// ---------- skeleton ----------
const N = 160; // raster size; skeleton points are mapped back to 0..100 units
const cache = new Map();

/** Zhang–Suen thinning on a binary N×N image (1 = ink). Mutates and returns it. */
function thin(img) {
  const at = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : img[y * N + x]);
  let changed = true;
  const del = [];
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
        if (!img[y * N + x]) continue;
        const p = [at(x, y - 1), at(x + 1, y - 1), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1), at(x - 1, y + 1), at(x - 1, y), at(x - 1, y - 1)];
        const b = p.reduce((a, c) => a + c, 0);
        if (b < 2 || b > 6) continue;
        let a = 0;
        for (let i = 0; i < 8; i++) if (!p[i] && p[(i + 1) % 8]) a++;
        if (a !== 1) continue;
        if (pass === 0 ? (p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) : (p[0] * p[2] * p[6] || p[0] * p[4] * p[6])) continue;
        del.push(y * N + x);
      }
      if (del.length) { changed = true; for (const i of del) img[i] = 0; }
    }
  }
  return img;
}

/**
 * The letter as data: `skeleton` (centre-line points, 0..100 units), `ink` (a coarse sample of the filled shape)
 * and its bounding box. Cached per letter.
 */
export function glyphShape(ch, script) {
  const key = `${script}:${ch}`;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  drawGlyph(ctx, ch, script, N, "#000");
  const px = ctx.getImageData(0, 0, N, N).data;
  const img = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) img[i] = px[i * 4 + 3] > 110 ? 1 : 0;
  const ink = [];
  for (let y = 0; y < N; y += 2) for (let x = 0; x < N; x += 2) if (img[y * N + x]) ink.push([(x * 100) / N, (y * 100) / N]);
  thin(img);
  const skeleton = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (img[y * N + x]) skeleton.push([((x + 0.5) * 100) / N, ((y + 0.5) * 100) / N]);
  const shape = { skeleton, ink };
  if (skeleton.length > 20) cache.set(key, shape); // don't cache a blank render from a font that hasn't loaded
  return shape;
}
