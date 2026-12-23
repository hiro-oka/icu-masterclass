// 講義スライドの読み上げ（kit_auto.py）が使う Web Worker。chibi-runtime の chibi-tts（chibi-yomi で読む）を、
// このファイルと同じフォルダの runtime/ と models/ から読み込み、文を声（24 kHz の Float32Array）にして返す。
// 受け取る: {type:"init"} / {type:"speak", id, text, voice, speed}
// 返す:     {type:"ready", sampleRate, voices} / {type:"error", message} / {type:"audio", id, audio, sampleRate, ms} か {type:"audio", id, error}
const HERE = new URL("./", import.meta.url);
let speaker = null, loading = null;

async function init() {
  const { load } = await import(new URL("runtime/js/tts.mjs", HERE).href);
  speaker = await load("chibi-tts", { base: new URL("models", HERE).href });
  self.postMessage({ type: "ready", sampleRate: speaker.sampleRate, voices: speaker.voices });
}

self.onmessage = async (e) => {
  const m = e.data || {};
  if (m.type === "init") {
    loading ||= init().catch((err) => {
      self.postMessage({ type: "error", message: String((err && err.message) || err) });
      throw err;
    });
    return;
  }
  if (m.type !== "speak") return;
  try {
    if (!loading) loading = init();
    await loading;
    const t0 = performance.now();
    const speed = Math.max(0.25, Math.min(4, Number(m.speed) || 1));
    const { audio, sampleRate } = speaker.speak(String(m.text || ""), { voice: m.voice || "yamato", speed });
    self.postMessage({ type: "audio", id: m.id, audio, sampleRate, ms: performance.now() - t0 }, [audio.buffer]);
  } catch (err) {
    self.postMessage({ type: "audio", id: m.id, error: String((err && err.message) || err) });
  }
};
