import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeWriting } from "../js/scoring.js";
import { densify } from "../js/geometry.js";
import { EN_STROKES } from "../js/strokes-en.js";
import { LEVELS } from "../js/levels.js";

const ref = (ch) => ({ strokes: EN_STROKES[ch], points: EN_STROKES[ch].flatMap((s) => densify(s)) });
// a child's version: smaller, shifted, a little wobbly
const childish = (strokes, k = 0.7, dx = 8, dy = 5, wob = 1.2) =>
  strokes.map((s) => densify(s, 3).map(([x, y], i) => [x * k + dx + Math.sin(i * 1.7) * wob, y * k + dy + Math.cos(i * 1.3) * wob]));

test("every letter written well earns 3 stars", () => {
  for (const ch of Object.keys(EN_STROKES)) {
    const r = gradeWriting(ref(ch), childish(EN_STROKES[ch]));
    assert.equal(r.stars, 3, `${ch}: cov ${r.coverage.toFixed(2)} prec ${r.precision.toFixed(2)}`);
  }
});

test("a different letter scores at most 1 star, at every age", () => {
  const pairs = [["O", "L"], ["A", "O"], ["H", "S"], ["T", "M"], ["X", "O"], ["B", "V"]];
  for (const level of Object.values(LEVELS)) for (const [want, wrote] of pairs) {
    const r = gradeWriting(ref(want), childish(EN_STROKES[wrote]), { level });
    assert.ok(r.stars <= 1, `${level.id}: ${want} vs ${wrote}: ${r.stars} stars`);
  }
});

test("a C for an E reads as 'E missing its middle line': Little 2 stars, Learner 1", () => {
  const r = (level) => gradeWriting(ref("E"), childish(EN_STROKES.C), { level });
  assert.equal(r(LEVELS.little).missing, 2);
  assert.equal(r(LEVELS.little).stars, 2);
  assert.equal(r(LEVELS.learner).stars, 1);
});

test("very shaky right letters are not mistaken for wrong letters", () => {
  const shaky = (st, w) => st.map((s) => densify(s, 3).map(([x, y], i) => [x + Math.sin(i * 0.9) * w, y + Math.cos(i * 0.7) * w]));
  for (const ch of Object.keys(EN_STROKES)) {
    const r = gradeWriting(ref(ch), shaky(EN_STROKES[ch], 8), { level: LEVELS.little });
    assert.ok(!r.wrongLetter, `${ch} flagged as wrong letter`);
  }
});

test("leaving out a line is flagged", () => {
  const r = gradeWriting(ref("E"), childish(EN_STROKES.E.slice(0, 3)));
  assert.equal(r.missing, 3);
  assert.ok(r.stars <= 1);
});

test("a reversed stroke is detected", () => {
  const strokes = EN_STROKES.T.map((s, i) => (i === 1 ? s.slice().reverse() : s));
  assert.equal(gradeWriting(ref("T"), childish(strokes)).reversed, 1);
});

test("tiny scribbles are asked to be bigger", () => {
  assert.ok(gradeWriting(ref("A"), [[[50, 50], [55, 55]]]).tooSmall);
});

// ---------- wrong letter, by comparing with the rest of the alphabet ----------
const rivalsOf = (ch) => Object.keys(EN_STROKES).filter((k) => k !== ch).map((k) => ({ k, pts: EN_STROKES[k].flatMap((s) => densify(s)) }));
const gradeAmong = (want, ink, level) => {
  const rv = rivalsOf(want);
  const r = gradeWriting(ref(want), ink, { level, rivals: rv.map((x) => x.pts) });
  return { ...r, looksLike: r.lookalike >= 0 ? rv[r.lookalike].k : null };
};

test("compared with the alphabet: shaky right letters are never called wrong, at any age", () => {
  const shaky = (st, w) => st.map((s) => densify(s, 3).map(([x, y], i) => [x + Math.sin(i * 0.9) * w, y + Math.cos(i * 0.7) * w]));
  for (const level of Object.values(LEVELS)) for (const ch of Object.keys(EN_STROKES)) for (const w of [2, 5, 8]) {
    const r = gradeAmong(ch, shaky(EN_STROKES[ch], w), level);
    assert.ok(!r.wrongLetter, `${level.id}: shaky ${ch} (wobble ${w}) called ${r.looksLike}`);
  }
});

test("compared with the alphabet: a C written for an E is named as C", () => {
  const r = gradeAmong("E", childish(EN_STROKES.C), LEVELS.little);
  assert.ok(r.wrongLetter);
  assert.equal(r.looksLike, "C");
  assert.ok(r.stars <= 1);
});

test("compared with the alphabet: most wrong letters are caught and named", () => {
  const letters = Object.keys(EN_STROKES);
  let tried = 0, caught = 0, named = 0;
  letters.forEach((want, i) => {
    const wrote = letters[(i + 7) % letters.length];
    const r = gradeAmong(want, childish(EN_STROKES[wrote]), LEVELS.learner);
    tried++; if (r.wrongLetter) caught++; if (r.looksLike === wrote) named++;
  });
  assert.ok(caught / tried >= 0.85, `caught ${caught}/${tried}`);
  assert.ok(named / tried >= 0.75, `named ${named}/${tried}`);
});
