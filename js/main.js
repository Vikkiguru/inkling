// Inkling: hash-routed views. #/  ·  #/ta  ·  #/ta/3  ·  #/ta/3/write  ·  #/settings  ·  #/edit/ta/3
import { ALPHABETS, SCRIPTS, letterList } from "./alphabets.js";
import { Board } from "./board.js";
import { settings, saveSettings, progressOf, recordResult, resetProgress, streak, strokesFor, hasCustomStrokes, saveStrokes, exportStrokes, importStrokes, currentLevel, setAge, setLevel } from "./store.js";
import { LEVELS, AGES, nextLevel } from "./levels.js";
import { sayLetter, speak, stopSpeaking, canSay, voiceFor, voicesLoaded, recordClip } from "./speech.js";

const app = document.getElementById("app");
const LISTS = Object.fromEntries(SCRIPTS.map((s) => [s, letterList(s)]));
const CHEERS = {
  en: ["Super!", "Great job!", "Wow!"], ta: ["சூப்பர்!", "அருமை!", "பிரமாதம்!"], hi: ["शाबाश!", "बहुत अच्छे!", "कमाल!"],
  te: ["శభాష్!", "చాలా బాగుంది!", "అద్భుతం!"], kn: ["ಶಾಬಾಸ್!", "ತುಂಬಾ ಚೆನ್ನಾಗಿದೆ!", "ಅದ್ಭುತ!"],
  ml: ["കൊള്ളാം!", "നന്നായി!", "അടിപൊളി!"], mr: ["शाब्बास!", "छान!", "खूप छान!"],
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const starRow = (n) => `<span class="mini-stars">${[0, 1, 2].map((k) => `<i class="${k < n ? "on" : ""}">★</i>`).join("")}</span>`;
const mastered = (L) => progressOf(L).write >= 2;

let teardown = [];
function clear() { teardown.forEach((f) => f()); teardown = []; stopSpeaking(); }

// ---------- home ----------
function home() {
  const days = streak();
  const cards = SCRIPTS.map((sc) => {
    const list = LISTS[sc], done = list.filter(mastered).length, A = ALPHABETS[sc];
    return `<a class="script-card" href="#/${sc}">
      <span class="sample ${sc}">${A.sample}</span>
      <span class="name">${A.label} <span class="${sc} native">${A.native}</span></span>
      <span class="meta">${done} of ${list.length} letters mastered</span>
      <span class="bar"><i style="width:${Math.round((100 * done) / list.length)}%"></i></span>
    </a>`;
  }).join("");
  app.innerHTML = `
    <header class="top">
      <span class="brand">Inkling</span>
      <a class="level-chip" href="#/settings" title="Writer's level">${currentLevel().icon} ${currentLevel().name}</a>
      ${days ? `<span class="streak" title="Days in a row">🔥 ${days}</span>` : ""}
      <a class="icon-btn" href="#/settings" aria-label="Grown-up settings">⚙️</a>
    </header>
    <section class="hello"><h1>Let's write! ✏️</h1><p>Pick your letters</p></section>
    <div class="scripts">${cards}</div>`;
}

// ---------- letter grid ----------
function grid(sc) {
  const A = ALPHABETS[sc];
  let idx = 0;
  const weak = LISTS[sc].map((L, i) => ({ L, i, p: progressOf(L) })).filter((x) => x.p.tries && x.p.write < 2);
  const groups = A.groups.map((g) => `
    <section class="group"><h2>${esc(g.label)} <span class="${sc}">${g.native}</span></h2>
      <div class="tiles">${g.items.map(() => {
        const i = idx++, L = LISTS[sc][i], p = progressOf(L);
        const badge = p.write ? starRow(p.write) : p.trace ? `<span class="mini-stars">✏️</span>` : "";
        const guided = strokesFor(L) ? "" : `<span class="free" title="No stroke order yet">•</span>`;
        return `<a class="tile${mastered(L) ? " done" : ""}" href="#/${sc}/${i}" aria-label="${esc(L.ch)}"><span class="ch ${sc}">${L.ch}</span>${badge}${guided}</a>`;
      }).join("")}</div>
    </section>`).join("");
  app.innerHTML = `
    <header class="top"><a class="icon-btn" href="#/" aria-label="Back">←</a><h1>${A.label} <span class="${sc}">${A.native}</span></h1></header>
    ${weak.length ? `<a class="practice-weak" href="#/${sc}/${weak[0].i}/write">🎯 Practise tricky letters (${weak.length})</a>` : ""}
    ${groups}`;
}

// ---------- practice ----------
function practice(sc, i, mode) {
  const list = LISTS[sc];
  if (!(i >= 0 && i < list.length)) { location.hash = `#/${sc}`; return; }
  const L = list[i];
  const level = currentLevel();
  const hidden = mode === "write" && !settings.showLetterInWrite && level.listeningGame;
  app.innerHTML = `
    <div class="practice">
      <header class="top">
        <a class="icon-btn" href="#/${sc}" aria-label="All letters">←</a>
        <div class="letter-card${hidden ? " hidden" : ""}">
          <span class="ch ${sc}">${hidden ? "?" : L.ch}</span>
          <span class="info"><span class="sound">${hidden ? "Listen 👂" : esc(L.sound)}</span>
            ${!hidden && L.word ? `<span class="word"><span class="${sc}">${esc(L.word)}</span> ${L.emoji || ""}</span>` : ""}</span>
        </div>
        <button class="icon-btn" id="say" aria-label="Say the letter" ${canSay(L) ? "" : "hidden"}>🔊</button>
        ${settings.recordVoice ? `<button class="icon-btn" id="rec" aria-label="Record the sound" aria-pressed="false">🎙</button>` : ""}
      </header>
      <div class="board-wrap"><div class="board" id="board"></div></div>
      <aside class="side">
        <div class="modes" role="group" aria-label="Mode">
          <a href="#/${sc}/${i}" aria-current="${mode === "trace"}">✏️ Trace</a>
          <a href="#/${sc}/${i}/write" aria-current="${mode === "write"}">⭐ Write</a>
        </div>
        <div class="stars" id="stars"></div>
        <p class="tip" id="tip"></p>
        <div class="actions" id="actions"></div>
        <div class="nudge" id="nudge" hidden></div>
      </aside>
    </div>`;
  const $ = (s) => app.querySelector(s);
  const go = (m) => { location.hash = `#/${sc}/${i}${m === "write" ? "/write" : ""}`; };
  const ui = {
    tip: (text, kind = "") => { $("#tip").textContent = text; $("#tip").className = `tip ${kind}`; },
    stars: (n) => { $("#stars").innerHTML = n == null ? "" : [0, 1, 2].map((k) => `<span class="${k < n ? "on" : ""}">★</span>`).join(""); },
    actions: (list) => {
      $("#actions").innerHTML = list.map((a) => `<button data-a="${a.id}" class="${a.cls}"><span class="i">${a.icon}</span>${a.label}</button>`).join("");
      list.forEach((a) => $(`[data-a="${a.id}"]`).addEventListener("click", a.run));
    },
    finished: (m, stars) => {
      const { levelUp, tooHard } = recordResult(L, m, stars);
      if (stars >= level.cheerFrom) celebrate(stars, L);
      if (levelUp) {
        const up = LEVELS[nextLevel(level.id)];
        nudge(`👏 Lots of perfect letters! <b>Grown-up:</b> ready for ${up.icon} ${up.name} (ages ${up.ages})? Grading gets a bit stricter.`,
          [["Yes, level up", () => { setLevel(up.id); route(); }], ["Not yet", null]]);
      } else if (tooHard) {
        nudge("This one is tricky! Let's trace it a few times first ✏️", [["Trace it", () => go("trace")], ["Keep writing", null]]);
      }
    },
    switchMode: go,
    next: () => { location.hash = i + 1 < list.length ? `#/${sc}/${i + 1}${mode === "write" ? "/write" : ""}` : `#/${sc}`; },
  };
  function nudge(html, buttons) {
    const box = $("#nudge");
    box.innerHTML = `<p>${html}</p><div>${buttons.map(([label], k) => `<button data-n="${k}" class="${k ? "" : "primary"}">${label}</button>`).join("")}</div>`;
    box.hidden = false;
    buttons.forEach(([, run], k) => box.querySelector(`[data-n="${k}"]`).addEventListener("click", () => { box.hidden = true; run?.(); }));
  }
  const board = new Board($("#board"), L, mode, ui);
  teardown.push(() => board.destroy());
  $("#say").addEventListener("click", () => sayLetter(L));
  const rec = $("#rec");
  if (rec) {
    let stop = null;
    rec.addEventListener("click", async () => {
      if (stop) { stop(); stop = null; return; }
      try {
        stop = await recordClip(L, () => { rec.setAttribute("aria-pressed", "false"); stop = null; ui.tip("Saved 🎙 — tap 🔊 to hear it", "good"); $("#say").hidden = false; });
        rec.setAttribute("aria-pressed", "true"); ui.tip("Recording… say the letter, then tap 🎙");
      } catch { ui.tip("Couldn't use the microphone", "warn"); }
    });
  }
  sizeBoard();
  const t = setTimeout(() => sayLetter(L), 500);
  teardown.push(() => clearTimeout(t));
}

function celebrate(stars, L) {
  const words = CHEERS[L.script];
  speak(words[Math.floor(Math.random() * words.length)], ALPHABETS[L.script].lang, { r: 0.95 });
  const board = document.getElementById("board");
  if (!board) return;
  const n = stars >= 3 ? 16 : 8;
  for (let k = 0; k < n; k++) {
    const s = document.createElement("span");
    s.className = "burst"; s.textContent = ["⭐", "✨", "🎉"][k % 3];
    const a = (k / n) * Math.PI * 2, r = 110 + Math.random() * 90;
    s.style.setProperty("--dx", `${Math.cos(a) * r}px`); s.style.setProperty("--dy", `${Math.sin(a) * r}px`);
    board.append(s); setTimeout(() => s.remove(), 1100);
  }
}

function sizeBoard() {
  const vw = innerWidth, vh = innerHeight, wide = vw > vh && vw >= 760;
  const size = wide ? Math.min(vw - 32 - 330 - 16, vh - 120) : Math.min(vw - 32, vh - 330);
  document.documentElement.style.setProperty("--board", `${Math.max(240, Math.floor(size))}px`);
}
addEventListener("resize", sizeBoard);

// ---------- settings ----------
function settingsView() {
  const toggle = (key, title, sub) => `
    <div class="row"><div class="txt"><span>${title}</span><small>${sub}</small></div>
      <button class="switch" role="switch" aria-checked="${!!settings[key]}" data-key="${key}" aria-label="${esc(title)}"></button></div>`;
  const voice = (lang) => (voiceFor(lang) ? "✅" : voicesLoaded() ? "❌ missing" : "…");
  app.innerHTML = `
    <header class="top"><a class="icon-btn" href="#/" aria-label="Back">←</a><h1>For grown-ups</h1></header>
    <div class="settings">
      <div class="row col"><div class="txt"><span>Writer's age</span>
          <small>Sets how strict the stars are: ${currentLevel().icon} <b>${currentLevel().name}</b> level (ages ${currentLevel().ages}).</small></div>
        <div class="ages">${AGES.map((a) => `<button data-age="${a}" aria-pressed="${settings.age === a}">${a}</button>`).join("")}</div></div>
      ${toggle("sound", "Sound", "Say the letter when it opens and when 🔊 is tapped.")}
      <div class="row"><div class="txt"><span>Sound speed</span><small>Slower is easier to follow.</small></div>
        <div class="seg">${["slower", "slow", "normal"].map((k) => `<button data-speed="${k}" aria-pressed="${settings.speed === k}">${k}</button>`).join("")}</div></div>
      ${toggle("repeat", "Say it twice", "The letter, a short pause, then once more.")}
      ${toggle("recordVoice", "Record my own voice", "Adds 🎙 on each letter. Clips stay on this device.")}
      <p class="note">Device voices — ${SCRIPTS.map((sc) => `${ALPHABETS[sc].label} ${voice(ALPHABETS[sc].lang)}`).join(" · ")}</p>

      <h2>Stroke editor</h2>
      <p class="note">Letters marked • have no stroke order yet: they can be traced freely and graded from the font shape.
        Draw their strokes once and they get guided tracing, the “Show me” animation and order checks.</p>
      <div class="editor-pick">${SCRIPTS.map((sc) => `<a class="pill" href="#/edit/${sc}/0">✍️ ${ALPHABETS[sc].label}</a>`).join("")}</div>
      <div class="editor-pick">
        <button class="pill" id="export">⬇️ Export strokes</button>
        <label class="pill">⬆️ Import strokes<input type="file" id="import" accept="application/json" hidden></label>
      </div>

      <button class="danger" id="reset">Reset all stars</button>
      <p class="note">Everything is saved in this browser only.</p>
    </div>`;
  app.querySelectorAll("[data-key]").forEach((b) => b.addEventListener("click", () => {
    settings[b.dataset.key] = !settings[b.dataset.key]; saveSettings(); b.setAttribute("aria-checked", String(settings[b.dataset.key]));
  }));
  app.querySelectorAll("[data-age]").forEach((b) => b.addEventListener("click", () => { setAge(+b.dataset.age); settingsView(); }));
  app.querySelectorAll("[data-speed]").forEach((b) => b.addEventListener("click", () => {
    settings.speed = b.dataset.speed; saveSettings();
    app.querySelectorAll("[data-speed]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  }));
  app.querySelector("#export").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([exportStrokes()], { type: "application/json" }));
    a.download = "inkling-strokes.json"; a.click();
  });
  app.querySelector("#import").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { alert(`Imported strokes for ${importStrokes(await f.text())} letters.`); } catch { alert("That file isn't an Inkling strokes file."); }
  });
  let armed = false;
  const reset = app.querySelector("#reset");
  reset.addEventListener("click", () => {
    if (!armed) { armed = true; reset.textContent = "Tap again to erase all stars"; setTimeout(() => { armed = false; reset.textContent = "Reset all stars"; }, 4000); return; }
    resetProgress(); reset.textContent = "Stars reset ✓"; armed = false;
  });
  if (!voicesLoaded()) { const t = setTimeout(() => location.hash === "#/settings" && settingsView(), 900); teardown.push(() => clearTimeout(t)); }
}

// ---------- stroke editor ----------
function editor(sc, i) {
  const list = LISTS[sc];
  if (!(i >= 0 && i < list.length)) { location.hash = `#/edit/${sc}/0`; return; }
  const L = list[i];
  const strip = list.map((x, k) => `<a class="strip-tile${k === i ? " here" : ""}${strokesFor(x) ? " has" : ""}" href="#/edit/${sc}/${k}"><span class="${sc}">${x.ch}</span></a>`).join("");
  app.innerHTML = `
    <div class="practice">
      <header class="top">
        <a class="icon-btn" href="#/settings" aria-label="Back">←</a>
        <h1>Stroke editor <span class="${sc}">${L.ch}</span></h1>
        ${hasCustomStrokes(L) ? `<button class="icon-btn" id="revert" aria-label="Remove my strokes for this letter">🗑</button>` : ""}
      </header>
      <div class="board-wrap"><div class="board" id="board"></div></div>
      <aside class="side">
        <p class="tip" id="tip"></p>
        <div class="actions" id="actions"></div>
        <div class="strip">${strip}</div>
      </aside>
    </div>`;
  const $ = (s) => app.querySelector(s);
  const ui = {
    tip: (text, kind = "") => { $("#tip").textContent = text; $("#tip").className = `tip ${kind}`; },
    stars: () => {},
    actions: (list) => {
      $("#actions").innerHTML = list.map((a) => `<button data-a="${a.id}" class="${a.cls}"><span class="i">${a.icon}</span>${a.label}</button>`).join("");
      list.forEach((a) => $(`[data-a="${a.id}"]`).addEventListener("click", a.run));
    },
    save: (strokes) => {
      if (!strokes.length) return ui.tip("Draw at least one stroke first", "warn");
      saveStrokes(L, strokes);
      ui.tip(`Saved ${strokes.length} stroke${strokes.length > 1 ? "s" : ""} ✓`, "good");
      setTimeout(() => { location.hash = i + 1 < list.length ? `#/edit/${sc}/${i + 1}` : "#/settings"; }, 700);
    },
  };
  const board = new Board($("#board"), L, "edit", ui);
  teardown.push(() => board.destroy());
  $("#revert")?.addEventListener("click", () => { saveStrokes(L, null); route(); });
  $(".strip-tile.here")?.scrollIntoView({ block: "nearest", inline: "center" });
  sizeBoard();
}

// ---------- first open: how old is the writer? ----------
function ageView() {
  app.innerHTML = `
    <section class="age-ask">
      <span class="brand">Inkling</span>
      <h1>How old is the writer?</h1>
      <p>So the stars are just right — not too easy, not too hard.</p>
      <div class="age-grid">${AGES.map((a) => `<button data-age="${a}">${a}</button>`).join("")}</div>
      <p class="note">Inkling is made for ages 3 to 6.</p>
      <p class="note">Grown-ups can change this any time in ⚙️ Settings. It stays on this device.</p>
    </section>`;
  app.querySelectorAll("[data-age]").forEach((b) => b.addEventListener("click", () => { setAge(+b.dataset.age); route(); }));
}

// ---------- router ----------
function route() {
  clear();
  const parts = (location.hash.slice(1) || "/").split("/").filter(Boolean);
  if (!AGES.includes(settings.age) && parts[0] !== "settings" && parts[0] !== "edit") return ageView();
  if (!parts.length) return home();
  if (parts[0] === "settings") return settingsView();
  if (parts[0] === "edit" && LISTS[parts[1]]) return editor(parts[1], +parts[2] || 0);
  if (!LISTS[parts[0]]) return home();
  if (parts.length === 1) return grid(parts[0]);
  return practice(parts[0], +parts[1], parts[2] === "write" ? "write" : "trace");
}

(async () => {
  try {
    await Promise.all([
      document.fonts.load(`500 40px "Noto Sans Tamil"`, "அ"),
      document.fonts.load(`500 40px "Noto Sans Devanagari"`, "क"),
      document.fonts.load(`400 40px "Andika"`, "A"),
      document.fonts.load(`500 40px "Noto Sans Telugu"`, "అ"),
      document.fonts.load(`500 40px "Noto Sans Kannada"`, "ಅ"),
      document.fonts.load(`500 40px "Noto Sans Malayalam"`, "അ"),
    ]);
  } catch { /* system fonts will do */ }
  addEventListener("hashchange", route);
  route();
})();
