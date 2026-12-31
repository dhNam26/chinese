export async function api(path, method = "GET", data) {
  const res = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message);
  return json.data;
}
export function speak(glyph) {
  if (!window.speechSynthesis) return;
  const voice = new SpeechSynthesisUtterance(glyph);
  voice.lang = "zh-CN";
  speechSynthesis.cancel();
  speechSynthesis.speak(voice);
}
