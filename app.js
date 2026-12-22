const API = "https://api.mymemory.translated.net/get";
const MAX_BYTES = 480; // MyMemory accepts at most 500 UTF-8 bytes per request

const $ = (id) => document.getElementById(id);
const input = $("input"), output = $("output"), statusEl = $("status"), copy = $("copy"), speakBtn = $("speak");
const buttons = [...document.querySelectorAll("[data-from], [data-speak]")];
const mics = buttons.filter((b) => b.dataset.speak);
const MAX_CHARS = 3000;
const bytes = (s) => new TextEncoder().encode(s).length;

// Split a line into pieces that fit in one request: by sentence, then word, then character.
function chunk(line) {
  const out = [];
  let cur = "";
  const add = (piece, splitters) => {
    if (bytes(cur + piece) <= MAX_BYTES) { cur += piece; return; }
    if (cur) { out.push(cur); cur = ""; }
    if (bytes(piece) <= MAX_BYTES) { cur = piece; return; }
    const [split, ...rest] = splitters;
    for (const p of split(piece)) add(p, rest);
  };
  add(line, [
    (s) => s.match(/[^.!?。！？；]+[.!?。！？；]*\s*|[.!?。！？；]+\s*/g),
    (s) => s.match(/\S+\s*|\s+/g),
    (s) => [...s],
  ]);
  if (cur) out.push(cur);
  return out;
}

function decodeEntities(s) {
  return new DOMParser().parseFromString(s.replace(/</g, "&lt;"), "text/html").documentElement.textContent;
}

async function translateChunk(text, from, to) {
  // onlyprivate skips the public phrase memory, whose near-matches can drop words; mt forces machine translation.
  const params = new URLSearchParams({ q: text, langpair: `${from}|${to}`, onlyprivate: 1, mt: 1 });
  const res = await fetch(`${API}?${params}`);
  const data = await res.json().catch(() => ({}));
  const result = data.responseData?.translatedText;
  if (res.status === 429 || data.quotaFinished || /^MYMEMORY WARNING/i.test(result ?? ""))
    throw new Error("Daily free limit reached. Please try again tomorrow.");
  if (!res.ok || Number(data.responseStatus) !== 200 || !result)
    throw new Error("The translation service returned an error. Please try again.");
  return decodeEntities(result);
}

async function translate(from, to) {
  stopSpeaking();
  primeSpeech();
  const text = input.value.trim();
  if (!text) { setStatus("Enter some text first."); input.focus(); return; }
  buttons.forEach((b) => (b.disabled = true));
  copy.disabled = speakBtn.disabled = true;
  output.value = "";
  output.lang = to;
  setStatus("Translating…");
  try {
    const lines = [];
    for (const line of text.split("\n")) {
      const parts = [];
      if (line.trim()) for (const c of chunk(line.trim())) parts.push(await translateChunk(c, from, to));
      lines.push(parts.join(to === "en" ? " " : ""));
    }
    output.value = lines.join("\n");
    copy.disabled = speakBtn.disabled = false;
    setStatus("");
    if (to === "zh-CN") speak(); // English input is answered with spoken Chinese
  } catch (e) {
    setStatus(e instanceof TypeError ? "Could not reach the translation service. Check your connection." : e.message, true);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

function setStatus(msg, error = false) {
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", error);
}
const updateCount = () => ($("count").textContent = `${input.value.length} / ${MAX_CHARS}`);

buttons.filter((b) => b.dataset.from).forEach((b) =>
  b.addEventListener("click", () => translate(b.dataset.from, b.dataset.to)));
input.addEventListener("input", updateCount);
$("clear").addEventListener("click", () => {
  cancelListening();
  stopSpeaking();
  input.value = ""; updateCount(); input.focus();
});
copy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(output.value); setStatus("Copied."); }
  catch { output.select(); setStatus("Press Ctrl/Cmd+C to copy."); }
});
updateCount();

// Voice output: read the translation aloud.
const synth = window.speechSynthesis;
let speaking = null;

// Higher is more natural. Browsers list voices in no useful order, and some are novelty voices.
function voiceScore(v) {
  const n = `${v.name} ${v.voiceURI}`;
  if (/natural|neural|premium|siri/i.test(n)) return 4;
  if (/enhanced|google/i.test(n)) return 3;
  if (/eddy|flo\b|grandma|grandpa|reed|rocko|sandy|shelley|albert|bad news|bells|boing|bubbles|cellos|fred|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox|good news|bahh|espeak|compact/i.test(n)) return 1;
  return 2;
}

// Voices for "zh-CN" or "en-US", best first. Cantonese is excluded: it is a different spoken language.
function voicesFor(lang) {
  const norm = (v) => v.lang.replace("_", "-").toLowerCase();
  const exact = (v) => norm(v) === lang.toLowerCase();
  return (synth?.getVoices() ?? [])
    .filter((v) => norm(v).startsWith(lang.slice(0, 2)) && !/hk|yue/.test(norm(v)))
    .sort((a, b) => exact(b) - exact(a) || voiceScore(b) - voiceScore(a));
}

let chosenVoice = null;
try { chosenVoice = localStorage.getItem("zhVoice"); } catch {}

function fillVoices() {
  const list = voicesFor("zh-CN");
  $("voicebar").hidden = list.length === 0;
  $("voice").replaceChildren(...list.map((v) => new Option(v.name, v.voiceURI)));
  if (list.some((v) => v.voiceURI === chosenVoice)) $("voice").value = chosenVoice;
}
fillVoices();
synth?.addEventListener?.("voiceschanged", fillVoices); // voices load in the background
$("voice").addEventListener("change", (e) => {
  chosenVoice = e.target.value;
  try { localStorage.setItem("zhVoice", chosenVoice); } catch {}
  if (output.value && output.lang === "zh-CN") speak(); // let them hear it
  else speak("你好，很高兴认识你。");
});

// Safari only allows speech that begins with a tap, so unlock it during the click.
function primeSpeech() {
  if (!synth || primeSpeech.done) return;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  synth.speak(u);
  primeSpeech.done = true;
}

function stopSpeaking() {
  if (!speaking) return;
  speaking = null;
  synth.cancel();
  speakBtn.textContent = "🔊 Listen";
}

function speak(sample) {
  if (!synth) { setStatus("This browser can't read text aloud."); return; }
  stopSpeaking();
  const lang = !sample && output.lang === "en" ? "en-US" : "zh-CN";
  const voices = synth.getVoices();
  const ranked = voicesFor(lang);
  const voice = (lang === "zh-CN" && ranked.find((v) => v.voiceURI === chosenVoice)) || ranked[0];
  if (voices.length && !voice) {
    setStatus(`No ${lang === "zh-CN" ? "Chinese" : "English"} voice is installed on this device.`, true);
    return;
  }
  // One utterance per sentence: some browsers cut off long ones.
  const parts = (sample ?? output.value).match(/[^.!?。！？\n]+[.!?。！？]*/g)?.filter((s) => s.trim()) ?? [];
  if (!parts.length) return;
  const session = (speaking = {});
  speakBtn.textContent = "⏹ Stop";
  session.queue = parts.map((text, i) => {
    const u = new SpeechSynthesisUtterance(text.trim());
    u.lang = lang;
    if (voice) u.voice = voice;
    u.onend = () => { if (speaking === session && i === parts.length - 1) stopSpeaking(); };
    u.onerror = () => {
      if (speaking !== session) return;
      stopSpeaking();
      setStatus("Could not play audio. Press Listen to try again.", true);
    };
    return u;
  });
  session.queue.forEach((u) => synth.speak(u));
}
speakBtn.addEventListener("click", () => (speaking ? stopSpeaking() : speak()));

// Voice input: speak, see the words as text, then translate when speech ends.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const VOICE_ERRORS = {
  "not-allowed": "Microphone access is blocked. Allow it in your browser settings.",
  "service-not-allowed": "Speech recognition is turned off in this browser or device.",
  "audio-capture": "No microphone was found.",
  "no-speech": "No speech was heard. Please try again.",
  "network": "Speech recognition could not connect. Check your connection.",
  "language-not-supported": "This browser can't recognize that language.",
};
let active = null; // { rec, cancelled } while listening

function cancelListening() {
  if (active) { active.cancelled = true; active.rec.abort(); }
}

function listen(mic) {
  if (active) { // second press: finish now, even if the browser never responds
    const { rec } = active;
    rec.stop();
    setTimeout(() => { if (active?.rec === rec) rec.onend(); }, 2000);
    return;
  }
  const session = (active = { rec: new Recognition(), cancelled: false });
  const { rec } = session;
  const label = mic.querySelector(".text"), original = label.innerHTML;
  let error = "";
  rec.lang = mic.dataset.speak;
  rec.interimResults = true;
  rec.onresult = (e) => {
    if (session.cancelled) return;
    input.value = [...e.results].map((r) => r[0].transcript).join("").slice(0, MAX_CHARS);
    updateCount();
  };
  rec.onerror = (e) => { error = VOICE_ERRORS[e.error] ?? "Voice input failed. Please try again."; };
  // Never fail silently: say so if the browser doesn't start listening.
  const watchdog = setTimeout(() => {
    if (active === session) setStatus("The microphone hasn't started. Allow microphone access if asked, or try Chrome, Edge or Safari.", true);
  }, 5000);
  rec.onstart = () => {
    clearTimeout(watchdog);
    label.textContent = "Listening… tap to stop";
    setStatus("Speak now.");
  };
  const finish = () => {
    if (active !== session) return;
    clearTimeout(watchdog);
    active = null;
    label.innerHTML = original;
    mic.classList.remove("listening");
    mic.setAttribute("aria-pressed", "false");
    buttons.forEach((b) => (b.disabled = false));
    if (session.cancelled) setStatus("");
    else if (error) setStatus(error, true);
    else if (!input.value.trim()) setStatus(VOICE_ERRORS["no-speech"], true);
    else translate(mic.dataset.speak === "zh-CN" ? "zh-CN" : "en", mic.dataset.target);
  };
  rec.onend = finish;

  stopSpeaking();
  primeSpeech();
  input.value = ""; output.value = ""; copy.disabled = speakBtn.disabled = true; updateCount();
  buttons.forEach((b) => (b.disabled = b !== mic));
  label.textContent = "Starting microphone…";
  mic.classList.add("listening");
  mic.setAttribute("aria-pressed", "true");
  setStatus("Allow microphone access if your browser asks.");
  try { rec.start(); } catch { error = "Voice input failed. Please try again."; finish(); }
}

if (Recognition) mics.forEach((m) => m.addEventListener("click", () => listen(m)));
else { document.querySelector(".voice").hidden = true; $("novoice").hidden = false; }
