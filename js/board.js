// The writing square: two stacked canvases (guide underneath, ink on top) drawn in 0..100 units.
// Modes: "trace" (guided), "write" (free, then graded) and "edit" (a grown-up draws the stroke order).
import { densify, length, dist, centroid, simplify, resample, isTap, shareWithin } from "./geometry.js";
import { drawGlyph, glyphShape } from "./glyph.js";
import { gradeWriting, followShare } from "./scoring.js";
import { strokesFor, hasCustomStrokes, settings, currentLevel } from "./store.js";
import { letterList } from "./alphabets.js";
import { penalises, mentions } from "./levels.js";

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export class Board {
  /**
   * @param host  element to fill
   * @param L     letter {ch, script, ...}
   * @param mode  "trace" | "write" | "edit"
   * @param ui    { tip(text, kind), stars(n|null), actions([...]), finished(mode, stars), celebrate(stars) }
   */
  constructor(host, L, mode, ui) {
    Object.assign(this, { host, L, mode, ui });
    this.level = currentLevel();
    this.near = this.level.near;
    this.strokes = mode === "edit" ? null : strokesFor(L);
    this.shape = glyphShape(L.ch, L.script);
    // the line we grade against: authored strokes when there are some, else the font's centre-line
    const skel = this.shape.skeleton, every = Math.max(1, Math.ceil(skel.length / 600));
    this.refPoints = this.strokes ? this.strokes.flatMap((s) => densify(s)) : skel.filter((_, i) => i % every === 0);
    this.strokeDense = this.strokes?.map((s) => densify(s));
    this.strokeGuide = !!this.strokes && L.script === "en" && !hasCustomStrokes(L);

    this.under = document.createElement("canvas");
    this.over = document.createElement("canvas");
    host.append(this.under, this.over);
    this.handlers = {
      pointerdown: (e) => this.down(e), pointermove: (e) => this.move(e),
      pointerup: (e) => this.up(e), pointercancel: (e) => this.up(e),
    };
    for (const [k, f] of Object.entries(this.handlers)) this.over.addEventListener(k, f);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.start();
    // the alphabet's other letters, to tell "a shaky அ" from "a different letter"; drawn ahead of time, when idle
    if (mode === "write") (window.requestIdleCallback || setTimeout)(() => this.rivalLetters());
  }
  rivalLetters() {
    if (!this.rivals) {
      this.rivalList = letterList(this.L.script).filter((x) => x.ch !== this.L.ch);
      this.rivals = this.rivalList.map((x) => { const st = strokesFor(x); return st ? st.flatMap((s) => densify(s)) : glyphShape(x.ch, x.script).skeleton; });
    }
    return this.rivals;
  }
  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.raf); this.anim = null; }

  // ---------- state ----------
  start() {
    this.ink = [];        // strokes drawn so far (write / edit / free trace)
    this.live = null;     // stroke under the finger
    this.k = 0;           // trace: index of the stroke being traced
    this.partial = [];    // trace: pieces of the current stroke
    this.scores = [];     // trace: how closely each stroke was followed
    this.result = null;   // write: grade
    this.finished = false;
    this.warnedDirection = false;
    this.ui.stars(null);
    if (this.mode === "trace") {
      if (this.strokes) {
        this.ui.tip("Watch first, then trace over the dots 👀");
        this.actions("trace");
        this.resize();
        setTimeout(() => this.demo([...this.strokes.keys()], () => !this.finished && this.ui.tip("Start at the green dot ●")), 400);
      } else {
        this.ui.tip("Trace over the dotted line, every part ✏️");
        this.actions("trace");
        this.resize();
      }
    } else if (this.mode === "write") {
      this.ui.tip("Write the letter in the box ✍️");
      this.actions("write");
      this.resize();
    } else {
      this.ink = (strokesFor(this.L) || []).map((s) => s.map((p) => p.slice()));
      this.ui.tip(this.ink.length ? "Saved strokes shown. Redraw to change them." : "Draw each stroke in order, in the direction you write it.");
      this.actions("edit");
      this.resize();
    }
  }

  actions(kind) {
    const A = (id, icon, label, run, cls = "") => ({ id, icon, label, run, cls });
    const demo = A("show", "▶", "Show me", () => this.demo(this.mode === "trace" && !this.finished ? [this.k] : [...this.strokes.keys()]));
    const sets = {
      trace: [this.strokes && demo, A("undo", "↶", "Undo", () => this.undo()), A("again", "⟲", "Start over", () => this.start()), A("next", "→", "Next", () => this.ui.next(), "quiet")],
      traceDone: [this.strokes && demo, A("again", "⟲", "Again", () => this.start()), A("write", "⭐", "Write it!", () => this.ui.switchMode("write"), "primary"), A("next", "→", "Next", () => this.ui.next(), "quiet")],
      write: [this.strokes && demo, A("undo", "↶", "Undo", () => this.undo()), A("clear", "🗑", "Clear", () => { this.ink = []; this.paint(); }), A("check", "✓", "Check", () => this.check(), "primary")],
      writeDone: [this.strokes && demo, A("again", "⟲", "Try again", () => this.start()), A("trace", "✏️", "Trace it", () => this.ui.switchMode("trace")), A("next", "→", "Next", () => this.ui.next(), "primary")],
      edit: [A("undo", "↶", "Undo", () => this.undo()), A("clear", "🗑", "Clear", () => { this.ink = []; this.paint(); }),
        A("play", "▶", "Play", () => { if (this.ink.length) { this.strokes = this.ink; this.demo([...this.ink.keys()]); } }),
        A("save", "💾", "Save", () => this.ui.save(this.ink.map((s) => simplify(s, 0.5).map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]))), "primary")],
    };
    this.ui.actions(sets[kind].filter(Boolean));
  }

  undo() {
    if (this.mode === "trace" && this.strokes) {
      if (this.partial.length) this.partial = [];
      else if (this.k > 0) { this.k--; this.scores.pop(); }
    } else this.ink.pop();
    this.paintGuide(); this.paint();
  }

  // ---------- size ----------
  resize() {
    const w = this.host.getBoundingClientRect().width;
    if (!w) return;
    const dpr = Math.min(3, devicePixelRatio || 1);
    for (const c of [this.under, this.over]) {
      c.width = c.height = Math.round(w * dpr);
      c.getContext("2d").setTransform((dpr * w) / 100, 0, 0, (dpr * w) / 100, 0, 0); // draw in 0..100 units
    }
    this.px = 100 / w; // one CSS pixel in units
    this.paintGuide(); this.paint();
  }

  // ---------- finger ----------
  at(e) { const r = this.over.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100]; }
  down(e) {
    if (this.live || this.finished || this.result) return;
    if (e.pointerType === "touch" && !e.isPrimary) return;
    this.stopDemo();
    this.over.setPointerCapture(e.pointerId);
    this.pointer = e.pointerId;
    this.live = [this.at(e)];
    this.paint();
    e.preventDefault();
  }
  move(e) {
    if (!this.live || e.pointerId !== this.pointer) return;
    const events = e.getCoalescedEvents?.() || [];
    for (const ev of events.length ? events : [e]) {
      const p = this.at(ev);
      if (dist(p, this.live[this.live.length - 1]) > 0.4) this.live.push(p);
    }
    this.paint();
    e.preventDefault();
  }
  up(e) {
    if (!this.live || e.pointerId !== this.pointer) return;
    const s = this.live; this.live = null;
    if (this.mode === "trace") (this.strokes ? this.traceGuided(s) : this.traceFree(s));
    else { this.ink.push(s); this.paint(); }
  }

  // ---------- trace: one authored stroke at a time ----------
  traceGuided(s) {
    const T = this.strokes[this.k], Td = this.strokeDense[this.k], { tol, follow: need, cover } = this.level.trace;
    if (isTap(T)) return dist(centroid(s), centroid(T)) < tol ? this.acceptStroke(1) : this.miss("Tap the dot ●");
    const follow = followShare(s, Td, tol);
    if (follow < need || length(s) < 3) return this.miss("Stay on the dotted line 🙂");
    if (!this.partial.length) {
      this.backwards = length(T) > 15 && dist(s[0], T[T.length - 1]) + 6 < dist(s[0], T[0]);
      if (this.backwards && penalises(this.level.direction, settings.strict)) return this.miss("Start at the green dot ●");
    }
    this.partial.push(s);
    if (shareWithin(Td, this.partial.flatMap((p) => densify(p)), tol) >= cover) return this.acceptStroke(follow);
    this.ui.tip("Keep going… 👍"); this.paint();
  }
  acceptStroke(score) {
    this.scores.push(score); this.partial = []; this.k++;
    if (this.backwards && !this.warnedDirection && mentions(this.level.direction)) { this.warnedDirection = true; this.ui.tip("Good! Next time start at the green dot ●", "warn"); }
    else this.ui.tip(this.k < this.strokes.length ? "Yes! Now the next one ➜" : "", "good");
    this.backwards = false;
    this.paintGuide(); this.paint();
    if (this.k >= this.strokes.length) this.finishTrace();
  }

  // ---------- trace: no stroke data, follow the font's centre-line freely ----------
  traceFree(s) {
    const { tol, follow, cover } = this.level.trace;
    if (followShare(s, this.refPoints, tol) < follow - 0.1 || length(s) < 3) return this.miss("Stay on the dotted line 🙂");
    this.ink.push(s);
    this.scores.push(followShare(s, this.refPoints, this.near - 1.5));
    const covered = shareWithin(this.refPoints, this.ink.flatMap((p) => densify(p)), this.near);
    this.paintGuide(); this.paint();
    if (covered >= Math.min(0.9, cover + 0.05)) this.finishTrace();
    else this.ui.tip(covered > 0.5 ? "Almost there — fill in the dotted parts 👍" : "Keep going… 👍");
  }

  miss(msg) {
    this.partial = []; this.paint();
    this.host.classList.remove("shake"); void this.host.offsetWidth; this.host.classList.add("shake");
    try { navigator.vibrate?.(40); } catch { /* none */ }
    this.ui.tip(msg, "warn");
    if (this.strokes) this.demo([this.k]);
  }
  finishTrace() {
    this.finished = true;
    const avg = this.scores.reduce((a, b) => a + b, 0) / Math.max(1, this.scores.length);
    const stars = avg >= this.level.stars[0] ? 3 : avg >= this.level.stars[1] ? 2 : 1;
    this.ui.stars(stars);
    this.ui.finished("trace", stars);
    this.ui.tip(stars === 3 ? "Perfect tracing! Now try ⭐ Write" : "Well done! Trace again or try ⭐ Write", "good");
    this.actions("traceDone");
    this.paintGuide(); this.paint();
  }

  // ---------- write: grade at the end ----------
  check() {
    if (!this.ink.length) return this.ui.tip("Write the letter first ✍️", "warn");
    const r = gradeWriting({ strokes: this.strokes, points: this.refPoints }, this.ink, { strict: settings.strict, level: this.level, rivals: this.rivalLetters() });
    if (r.tooSmall) return this.ui.tip("Write it bigger — fill the box! 📏", "warn");
    this.result = r;
    this.near = r.near;
    this.ui.stars(r.stars);
    this.ui.finished("write", r.stars);
    const { tip, kind } = this.level.gentleTips ? this.gentleTip(r) : this.fullTip(r);
    this.ui.tip(tip, kind);
    this.actions("writeDone");
    this.paintGuide(); this.paint();
    if (r.reversed >= 0 && r.missing < 0 && mentions(this.level.direction)) setTimeout(() => this.demo([r.reversed]), 900);
  }

  /** Little and Learner levels: short, positive, one thing at a time. */
  gentleTip(r) {
    if (r.stars === 3) return { tip: "Wonderful! ⭐⭐⭐", kind: "good" };
    if (r.small && r.stars < 2) return { tip: "Make it bigger! 📏", kind: "warn" };
    if (r.wrongLetter) {
      const other = this.rivalList[r.lookalike]?.ch;
      return { tip: other ? `That looks like ${other} — let's write ${this.L.ch}! Look at the card 🌟` : "Hmm, that looks like a different letter. Look at the card and try again 🌟", kind: "warn" };
    }
    if (r.missing >= 0) return { tip: "Great try! One more line — see the orange dashes 🌟", kind: "warn" };
    if (r.reversed >= 0 && mentions(this.level.direction)) return { tip: `Super! Start line ${r.reversed + 1} at the green dot next time ●`, kind: "good" };
    if (r.stars === 2) return { tip: "Very good! 🌟", kind: "good" };
    return { tip: r.stars === 1 ? "Great try! Let's do it again 🌟" : "Let's trace it first ✏️", kind: "warn" };
  }

  /** Writer and Pro levels: the most useful fix. */
  fullTip(r) {
    let tip, kind = "warn";
    if (r.small && r.stars < 2) tip = "Write it bigger — fill the box! 📏";
    else if (r.missing >= 0) tip = `You missed line ${r.missing + 1} — see the orange dashes`;
    else if (r.precision < 0.85) tip = "Some lines went off the letter — see the orange bits";
    else if (r.coverage < 0.85) tip = "A part is missing — see the orange dashes";
    else if (r.reversed >= 0 && mentions(this.level.direction)) tip = `Line ${r.reversed + 1}: start from the other end — watch!`;
    else if (r.order && mentions(this.level.order)) tip = `Draw line ${r.order[0] + 1} before line ${r.order[1] + 1}`;
    else if (r.stars === 3) { tip = "Wonderful! ⭐⭐⭐"; kind = "good"; }
    else { tip = r.stars === 2 ? "Very good! Once more for 3 stars" : "Good try! Let's practise again"; kind = r.stars === 2 ? "good" : "warn"; }
    if (r.stars === 3 && r.small) tip += " (next time, a bit bigger 📏)";
    return { tip, kind };
  }

  // ---------- "show me" animation ----------
  demo(indices, done) {
    if (!this.strokes) return;
    this.stopDemo();
    const speed = 55; // units per second
    this.anim = { t0: performance.now(), done, parts: indices.map((i) => ({ i, ms: Math.max(380, (length(this.strokes[i]) / speed) * 1000) })) };
    const tick = () => {
      if (!this.anim) return;
      this.paint();
      if (this.anim.over) { const f = this.anim.done; this.anim = null; this.paint(); f?.(); return; }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  stopDemo() { cancelAnimationFrame(this.raf); if (this.anim) { this.anim = null; this.paint(); } }

  // ---------- painting ----------
  line(ctx, pts, color, width, dash) {
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = ctx.lineJoin = "round";
    if (dash) ctx.setLineDash(dash);
    if (pts.length === 1) { ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], width / 2, 0, 7); ctx.fill(); }
    else { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
    ctx.restore();
  }
  badge(ctx, p, n, color) {
    ctx.save(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p[0], p[1], 4.2, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "800 4.8px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(n, p[0], p[1] + 0.3); ctx.restore();
  }
  arrowHead(ctx, s, color) {
    if (s.length < 2) return;
    const pts = resample(s, Math.max(4, Math.ceil(length(s) / 2)));
    const e = pts[pts.length - 1], f = pts[pts.length - 3] || pts[0], a = Math.atan2(e[1] - f[1], e[0] - f[0]);
    ctx.save(); ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(e[0] + Math.cos(a) * 2, e[1] + Math.sin(a) * 2);
    ctx.lineTo(e[0] - 4.5 * Math.cos(a - 0.5), e[1] - 4.5 * Math.sin(a - 0.5));
    ctx.lineTo(e[0] - 4.5 * Math.cos(a + 0.5), e[1] - 4.5 * Math.sin(a + 0.5));
    ctx.fill(); ctx.restore();
  }
  dots(ctx, pts, color, r = 0.55, every = 3) {
    ctx.save(); ctx.fillStyle = color;
    pts.forEach((p, i) => { if (i % every === 0) { ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fill(); } });
    ctx.restore();
  }

  paintGuide() {
    const ctx = this.under.getContext("2d");
    if (!this.px) return;
    ctx.clearRect(0, 0, 100, 100);
    const c = { guide: cssVar("--guide"), grid: cssVar("--grid"), good: cssVar("--good"), warn: cssVar("--warn"), path: cssVar("--path"), faint: cssVar("--muted") };
    // centre cross
    ctx.save(); ctx.strokeStyle = c.grid; ctx.lineWidth = this.px * 1.5; ctx.setLineDash([this.px * 6, this.px * 8]);
    ctx.beginPath(); ctx.moveTo(50, 4); ctx.lineTo(50, 96); ctx.moveTo(4, 50); ctx.lineTo(96, 50); ctx.stroke(); ctx.restore();

    const letter = () => (this.strokeGuide ? this.strokes.forEach((s) => this.line(ctx, s, c.guide, 11)) : drawGlyph(ctx, this.L.ch, this.L.script, 100, c.guide));

    if (this.mode === "edit") {
      letter();
      if (!this.strokeGuide) this.dots(ctx, this.shape.skeleton, c.faint + "66", 0.35, 4);
    } else if (this.mode === "trace") {
      letter();
      if (this.strokes) {
        this.strokes.forEach((s, i) => { if (i > this.k) this.line(ctx, s, c.faint + "55", 1.4, [0.1, 3.2]); });
        if (!this.finished && this.k < this.strokes.length) {
          const s = this.strokes[this.k];
          this.line(ctx, s, c.path + "bb", 2.2, [0.1, 3.4]);
          if (!isTap(s)) this.arrowHead(ctx, s, c.path);
          this.badge(ctx, s[0], this.k + 1, c.good);
        }
      } else if (!this.finished) {
        const ink = this.ink.flatMap((p) => densify(p));
        const todo = ink.length ? this.refPoints.filter((p) => !ink.some((q) => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 <= this.near * this.near)) : this.refPoints;
        this.dots(ctx, todo, c.path + "cc", 0.75, 2);
      }
    } else if (this.result) {
      letter();
      const { refErr, missing } = this.result;
      // parts of the letter her writing never reached: orange dashes
      let run = [];
      const flush = () => { if (run.length > 1) this.line(ctx, run, c.warn, 3.5, [2, 2.6]); else if (run.length) this.dots(ctx, run, c.warn, 1.4, 1); run = []; };
      if (this.strokes) {
        let off = 0;
        this.strokeDense.forEach((s, i) => {
          if (i === missing) this.line(ctx, s, c.warn, 4, [2.5, 3]);
          else s.forEach((p, j) => { if (refErr[off + j] > this.near) run.push(p); else flush(); });
          flush(); off += s.length;
        });
      } else this.dots(ctx, this.refPoints.filter((_, i) => refErr[i] > this.near), c.warn, 1.1, 1);
    }
    // write mode before checking: an empty box on purpose — the letter is only on the card above
  }

  paint() {
    const ctx = this.over.getContext("2d");
    if (!this.px) return;
    ctx.clearRect(0, 0, 100, 100);
    const ink = cssVar("--ink-pen"), good = cssVar("--good"), warn = cssVar("--warn");
    if (this.mode === "trace") {
      if (this.strokes) {
        for (let i = 0; i < this.k; i++) this.line(ctx, this.strokes[i], ink, 6);
        for (const s of this.partial) this.line(ctx, s, ink + "bb", 5.5);
      } else for (const s of this.ink) this.line(ctx, s, ink, 5.5);
    } else if (this.mode === "write" && this.result) {
      const { fitted, inkErr } = this.result;
      fitted.forEach((s, i) => {
        if (s.length === 1) return this.line(ctx, s, good, 5.5);
        for (let j = 1; j < s.length; j++) this.line(ctx, [s[j - 1], s[j]], inkErr[i][j] <= this.near ? good : warn, 5.5);
      });
    } else {
      for (const s of this.ink) this.line(ctx, s, ink, this.mode === "edit" ? 3 : 5.5);
      if (this.mode === "edit") this.ink.forEach((s, i) => { if (!isTap(s)) this.arrowHead(ctx, s, ink); this.badge(ctx, s[0], i + 1, good); });
    }
    if (this.live) this.line(ctx, this.live, ink, this.mode === "edit" ? 3 : 5.5);
    if (this.anim) this.paintDemo(ctx);
  }

  paintDemo(ctx) {
    const a = this.anim, t = performance.now() - a.t0, color = cssVar("--demo"), gap = 260;
    let at = 0;
    for (const { i, ms } of a.parts) {
      if (t < at) break;
      const s = this.strokes[i], f = Math.min(1, (t - at) / ms);
      const pts = resample(s, Math.max(2, Math.ceil(length(s) / 0.8)));
      const m = Math.max(1, Math.round(f * (pts.length - 1)));
      this.line(ctx, pts.slice(0, m + 1), color, 5.5);
      if (f < 1) {
        ctx.save(); ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.arc(pts[m][0], pts[m][1], 4, 0, 7); ctx.fill(); ctx.restore();
        this.badge(ctx, s[0], i + 1, cssVar("--good"));
      }
      at += ms + gap;
    }
    if (t > at + 300) a.over = true;
  }
}
