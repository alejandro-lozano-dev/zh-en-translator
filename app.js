const API = "https://api.mymemory.translated.net/get";
const MAX_BYTES = 480; // MyMemory accepts at most 500 UTF-8 bytes per request

const $ = (id) => document.getElementById(id);
const input = $("input"), output = $("output"), statusEl = $("status"), copy = $("copy");
const buttons = [...document.querySelectorAll("[data-from]")];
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
  const text = input.value.trim();
  if (!text) { setStatus("Enter some text first."); input.focus(); return; }
  buttons.forEach((b) => (b.disabled = true));
  copy.disabled = true;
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
    copy.disabled = false;
    setStatus("");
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
const updateCount = () => ($("count").textContent = `${input.value.length} / 3000`);

buttons.forEach((b) => b.addEventListener("click", () => translate(b.dataset.from, b.dataset.to)));
input.addEventListener("input", updateCount);
$("clear").addEventListener("click", () => {
  input.value = ""; updateCount(); input.focus();
});
copy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(output.value); setStatus("Copied."); }
  catch { output.select(); setStatus("Press Ctrl/Cmd+C to copy."); }
});
updateCount();
