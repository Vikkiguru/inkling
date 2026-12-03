// Everything is kept on this device: progress, settings and custom strokes in localStorage, voice clips in IndexedDB.
import { EN_STROKES } from "./strokes-en.js";
import { LEVELS, levelForAge, nextLevel } from "./levels.js";

const ls = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: not kept */ } },
};

export const keyOf = (L) => `${L.script}:${L.ch}`;

// ---------- settings ----------
export const settings = Object.assign(
  { age: null, level: null, strict: false, showLetterInWrite: true, sound: true, repeat: true, speed: "slow", recordVoice: false },
  ls.get("inkling.settings", {}),
);
export const saveSettings = () => ls.set("inkling.settings", settings);

// ---------- age and level ----------
export const currentLevel = () => LEVELS[settings.level] || LEVELS[settings.age ? levelForAge(settings.age) : "writer"];
export function setAge(age) {
  settings.age = age; settings.level = levelForAge(age);
  saveSettings(); ls.set("inkling.run", []);
}
export function setLevel(id) { settings.level = id; saveSettings(); ls.set("inkling.run", []); }
export const LEVEL_UP_AFTER = 8;   // 3-star Write results on different letters in a row
export const TOO_HARD_AFTER = 5;   // 0-1 star Write results in a row on one letter

// ---------- progress: best stars per letter per mode, plus attempts and streak ----------
let progress = ls.get("inkling.progress", {});
export const progressOf = (L) => progress[keyOf(L)] || { trace: 0, write: 0, tries: 0 };
/** Saves a result and says whether to suggest the next level, or going back to Trace for this letter. */
export function recordResult(L, mode, stars) {
  const p = (progress[keyOf(L)] ||= { trace: 0, write: 0, tries: 0 });
  p[mode] = Math.max(p[mode] || 0, stars);
  p.tries++; p.last = Date.now();
  let levelUp = false, tooHard = false;
  if (mode === "write") {
    p.low = stars <= 1 ? (p.low || 0) + 1 : 0;
    tooHard = p.low >= TOO_HARD_AFTER;
    if (tooHard) p.low = 0;
    let run = ls.get("inkling.run", []);
    run = stars === 3 ? [...run.filter((k) => k !== keyOf(L)), keyOf(L)] : [];
    levelUp = run.length >= LEVEL_UP_AFTER && !!nextLevel(currentLevel().id);
    ls.set("inkling.run", levelUp ? [] : run);
  }
  ls.set("inkling.progress", progress);
  bumpStreak();
  return { levelUp, tooHard };
}
export function resetProgress() { progress = {}; ls.set("inkling.progress", progress); }

const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
export function streak() {
  const s = ls.get("inkling.streak", { days: 0, last: null });
  const yesterday = day(Date.now() - 864e5);
  return s.last === day() || s.last === yesterday ? s.days : 0;
}
function bumpStreak() {
  const s = ls.get("inkling.streak", { days: 0, last: null });
  if (s.last === day()) return;
  s.days = s.last === day(Date.now() - 864e5) ? s.days + 1 : 1;
  s.last = day();
  ls.set("inkling.streak", s);
}

// ---------- strokes: built-in English, plus any drawn in the Stroke Editor (which win) ----------
let custom = ls.get("inkling.strokes", {});
export const strokesFor = (L) => custom[keyOf(L)] || (L.script === "en" ? EN_STROKES[L.ch] : null) || null;
export const hasCustomStrokes = (L) => !!custom[keyOf(L)];
export function saveStrokes(L, strokes) {
  if (strokes && strokes.length) custom[keyOf(L)] = strokes; else delete custom[keyOf(L)];
  ls.set("inkling.strokes", custom);
}
export const exportStrokes = () => JSON.stringify({ app: "inkling", version: 1, strokes: custom }, null, 1);
export function importStrokes(text) {
  const data = JSON.parse(text);
  const incoming = data.strokes || data;
  let n = 0;
  for (const [k, v] of Object.entries(incoming)) {
    const ok = /^(en|ta|hi):/.test(k) && Array.isArray(v) && v.every((s) => Array.isArray(s) && s.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)));
    if (ok) { custom[k] = v; n++; }
  }
  ls.set("inkling.strokes", custom);
  return n;
}

// ---------- recorded voice clips ----------
export const clips = (() => {
  let dbp;
  const open = () => (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open("inkling", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("clips");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction("clips", mode), req = fn(t.objectStore("clips"));
      t.oncomplete = () => res(req?.result); t.onerror = () => rej(t.error);
    });
  };
  return {
    get: (k) => tx("readonly", (s) => s.get(k)).catch(() => null),
    put: (k, blob) => tx("readwrite", (s) => s.put(blob, k)).catch(() => null),
  };
})();
