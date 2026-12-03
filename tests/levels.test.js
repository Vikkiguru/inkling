import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeWriting } from "../js/scoring.js";
import { densify } from "../js/geometry.js";
import { EN_STROKES } from "../js/strokes-en.js";
import { LEVELS, levelForAge, nextLevel } from "../js/levels.js";

const ref = (ch) => ({ strokes: EN_STROKES[ch], points: EN_STROKES[ch].flatMap((s) => densify(s)) });
const wobbly = (strokes, wob) => strokes.map((s) => densify(s, 3).map(([x, y], i) => [x + Math.sin(i * 0.9) * wob, y + Math.cos(i * 0.7) * wob]));
const grade = (ch, ink, id, strict = false) => gradeWriting(ref(ch), ink, { level: LEVELS[id], strict });

test("ages map to the four levels", () => {
  assert.deepEqual([3, 4, 5, 6, 7, 8, 9, 10].map(levelForAge), ["little", "little", "learner", "learner", "writer", "writer", "pro", "pro"]);
  assert.equal(nextLevel("little"), "learner");
  assert.equal(nextLevel("pro"), null);
});

test("the same shaky letter earns more stars for younger writers", () => {
  for (const ch of ["A", "O", "S", "M"]) {
    const ink = wobbly(EN_STROKES[ch], 9);
    const s = ["little", "learner", "writer", "pro"].map((id) => grade(ch, ink, id).stars);
    for (let i = 1; i < s.length; i++) assert.ok(s[i] <= s[i - 1], `${ch}: ${s.join(",")}`);
    assert.ok(s[0] > s[3], `${ch}: little ${s[0]} should beat pro ${s[3]}`);
  }
});

test("a neat letter gets 3 stars at every level", () => {
  for (const id of Object.keys(LEVELS)) assert.equal(grade("E", wobbly(EN_STROKES.E, 0.8), id).stars, 3, id);
});

test("a missed line: up to 2 stars for Little, 1 for the rest", () => {
  const ink = wobbly(EN_STROKES.E.slice(0, 3), 0.8);
  assert.equal(grade("E", ink, "little").stars, 2);
  for (const id of ["learner", "writer", "pro"]) assert.ok(grade("E", ink, id).stars <= 1, id);
});

test("a backwards line costs a star only where the level says so", () => {
  const ink = wobbly(EN_STROKES.T.map((s, i) => (i === 1 ? s.slice().reverse() : s)), 0.8);
  assert.equal(grade("T", ink, "little", true).stars, 3);
  assert.equal(grade("T", ink, "learner", true).stars, 3);
  assert.equal(grade("T", ink, "writer", false).stars, 3);
  assert.equal(grade("T", ink, "writer", true).stars, 2);
  assert.equal(grade("T", ink, "pro", false).stars, 2);
});

test("the 'write it bigger' size depends on the level", () => {
  const ink = [[[40, 40], [52, 52]]]; // ~12 units
  assert.ok(!grade("A", ink, "little").tooSmall);
  assert.ok(grade("A", ink, "pro").tooSmall);
});
