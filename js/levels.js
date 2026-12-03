// How strictly to grade, by the writer's age (the app is for ages 3–6). Distances are in units of the 100-unit box.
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
};

export const LEVEL_ORDER = ["little", "learner"];
export const AGES = [3, 4, 5, 6];

export const levelForAge = (age) => (age <= 4 ? "little" : "learner");
export const nextLevel = (id) => LEVEL_ORDER[LEVEL_ORDER.indexOf(id) + 1] || null;

/** Does a check of this kind cost a star right now? */
export const penalises = (mode, strict) => mode === "always" || (mode === "strict" && strict);
/** Should the child be told about it at all? */
export const mentions = (mode) => mode !== "never";
