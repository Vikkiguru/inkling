// Saying letters out loud: a recorded clip if a grown-up made one, otherwise the device's text-to-speech voice.
import { settings, clips, keyOf } from "./store.js";
import { ALPHABETS } from "./alphabets.js";

const RATES = { slower: { tts: 0.4, clip: 0.65 }, slow: { tts: 0.6, clip: 0.8 }, normal: { tts: 0.9, clip: 1 } };
const rate = () => RATES[settings.speed] || RATES.slow;

let voices = [];
const refresh = () => { try { voices = speechSynthesis.getVoices() || []; } catch { voices = []; } };
if ("speechSynthesis" in window) { refresh(); speechSynthesis.addEventListener?.("voiceschanged", refresh); }

export const voiceFor = (lang) => voices.find((v) => v.lang.replace("_", "-").toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
export const voicesLoaded = () => voices.length > 0;

// iOS only allows speech that a tap started; a silent utterance on the first tap unlocks later automatic speech.
document.addEventListener("pointerdown", () => {
  try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch { /* none */ }
}, { once: true, capture: true });

let repeatTimer = 0, audio = null;

export function stopSpeaking() {
  clearTimeout(repeatTimer);
  try { speechSynthesis.cancel(); } catch { /* none */ }
  audio?.pause();
}

export function speak(text, lang, { times = 1, r = rate().tts } = {}) {
  if (!settings.sound || !text || !("speechSynthesis" in window)) return false;
  const v = voiceFor(lang);
  if (voices.length && !v) return false;
  stopSpeaking();
  let left = times;
  const once = () => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = v ? v.lang : lang; if (v) u.voice = v; u.rate = r;
    u.onend = () => { if (--left > 0) repeatTimer = setTimeout(once, 650); };
    speechSynthesis.speak(u);
  };
  try { once(); return true; } catch { return false; }
}

export async function sayLetter(L) {
  if (!settings.sound) return;
  const blob = await clips.get(keyOf(L));
  if (blob) {
    try {
      stopSpeaking();
      audio = new Audio(URL.createObjectURL(blob));
      audio.preservesPitch = true; audio.playbackRate = rate().clip;
      await audio.play();
      return;
    } catch { /* fall back to the voice */ }
  }
  speak(L.ch, ALPHABETS[L.script].lang, { times: settings.repeat ? 2 : 1 });
}

export const canSay = (L) =>
  settings.sound && (settings.recordVoice || ("speechSynthesis" in window && (!voices.length || !!voiceFor(ALPHABETS[L.script].lang))));

/** Record a short clip of a grown-up saying the letter. Returns a stop function; resolves `onSaved` when stored. */
export async function recordClip(L, onSaved) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream), chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    await clips.put(keyOf(L), new Blob(chunks, { type: chunks[0]?.type || "audio/webm" }));
    onSaved?.();
  };
  rec.start();
  const timer = setTimeout(() => rec.state === "recording" && rec.stop(), 5000);
  return () => { clearTimeout(timer); if (rec.state === "recording") rec.stop(); };
}
