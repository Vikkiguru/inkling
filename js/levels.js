// How strictly to grade, by the writer's age. Distances are in units of the 100-unit box.
// checks: "never" = not checked, "hint" = a tip only, "strict" = minus one star when Strict is on, "always" = minus one star.
export const LEVELS = {
  little: {
    id: "little", name: "Little", icon: "🐣", ages: "3–4",
    near: 10, stars: [0.8, 0.65, 0.4],
    trace: { tol: 12, follow: 0.45, cover: 0.7 },
    tooSmall: 10, missingCap: 2, squashMax: 2.0,
    direction: "never", order: "never",
    cheerFrom: 1, gentleTips: true, listeningGame: false,
  },
  learner: {
    id: "learner", name: "Learner", icon: "🌱", ages: "5–6",
    near: 8.5, stars: [0.87, 0.72, 0.5],
    trace: { tol: 10, follow: 0.55, cover: 0.78 },
    tooSmall: 12, missingCap: 1, squashMax: 1.8,
    direction: "hint", order: "never",
    cheerFrom: 2, gentleTips: true, listeningGame: false,
  },
  writer: {
    id: "writer", name: "Writer", icon: "🌿", ages: "7–8",
    near: 7.5, stars: [0.9, 0.78, 0.55],
    trace: { tol: 9, follow: 0.6, cover: 0.8 },
    tooSmall: 14, missingCap: 1, squashMax: 1.6,
    direction: "strict", order: "strict",
    cheerFrom: 2, gentleTips: false, listeningGame: true,
  },
  pro: {
    id: "pro", name: "Pro", icon: "🌳", ages: "9–10+",
    near: 6.5, stars: [0.93, 0.85, 0.65],
    trace: { tol: 8, follow: 0.7, cover: 0.85 },
    tooSmall: 16, missingCap: 1, squashMax: 1.4,
    direction: "always", order: "always",
    cheerFrom: 3, gentleTips: false, listeningGame: true,
  },
};

export const LEVEL_ORDER = ["little", "learner", "writer", "pro"];
export const AGES = [3, 4, 5, 6, 7, 8, 9, 10];

export const levelForAge = (age) => (age <= 4 ? "little" : age <= 6 ? "learner" : age <= 8 ? "writer" : "pro");
export const nextLevel = (id) => LEVEL_ORDER[LEVEL_ORDER.indexOf(id) + 1] || null;

/** Does a check of this kind cost a star right now? */
export const penalises = (mode, strict) => mode === "always" || (mode === "strict" && strict);
/** Should the child be told about it at all? */
export const mentions = (mode) => mode !== "never";
