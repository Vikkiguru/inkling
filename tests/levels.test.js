import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeWriting } from "../js/scoring.js";
import { densify } from "../js/geometry.js";
import { EN_STROKES } from "../js/strokes-en.js";
import { LEVELS, AGES, levelForAge, nextLevel } from "../js/levels.js";

const ref = (ch) => ({ strokes: EN_STROKES[ch], points: EN_STROKES[ch].flatMap((s) => densify(s)) });
const wobbly = (strokes, wob) => strokes.map((s) => densify(s, 3).map(([x, y], i) => [x + Math.sin(i * 0.9) * wob, y + Math.cos(i * 0.7) * wob]));
const grade = (ch, ink, id, strict = false) => gradeWriting(ref(ch), ink, { level: LEVELS[id], strict });

test("ages 3-6 map to the two levels", () => {
  assert.deepEqual(AGES, [3, 4, 5, 6]);
  assert.deepEqual(AGES.map(levelForAge), ["little", "little", "learner", "learner"]);
  assert.equal(nextLevel("little"), "learner");
  assert.equal(nextLevel("learner"), null);
});

test("the same shaky letter earns more stars for younger writers", () => {
  for (const ch of ["A", "O", "S", "M"]) {
    const ink = wobbly(EN_STROKES[ch], 9);
    const [little, learner] = ["little", "learner"].map((id) => grade(ch, ink, id).stars);
    assert.ok(little >= learner, `${ch}: little ${little}, learner ${learner}`);
  }
});

test("a neat letter gets 3 stars at every level", () => {
  for (const id of Object.keys(LEVELS)) assert.equal(grade("E", wobbly(EN_STROKES.E, 0.8), id).stars, 3, id);
});

test("a missed line: up to 2 stars for Little, 1 for Learner", () => {
  const ink = wobbly(EN_STROKES.E.slice(0, 3), 0.8);
  assert.equal(grade("E", ink, "little").stars, 2);
  assert.ok(grade("E", ink, "learner").stars <= 1);
});

test("a very shaky O: Little is more forgiving than Learner", () => {
  const ink = wobbly(EN_STROKES.O, 9);
  assert.ok(grade("O", ink, "little").stars > grade("O", ink, "learner").stars);
});

test("a backwards line never costs a star at ages 3-6", () => {
  const ink = wobbly(EN_STROKES.T.map((s, i) => (i === 1 ? s.slice().reverse() : s)), 0.8);
  for (const id of ["little", "learner"]) assert.equal(grade("T", ink, id, true).stars, 3, id);
});

test("the 'write it bigger' size depends on the level", () => {
  const ink = [[[40, 40], [52, 52]]]; // ~12 units
  assert.ok(!grade("A", ink, "little").tooSmall);
  assert.ok(grade("A", [[[40, 40], [50, 50]]], "learner").tooSmall);
});
