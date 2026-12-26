export async function transcribe(file, language, signal, progress) {
  if (!file) throw Error("Choose a video or audio file first.");
  if (file.size > 200 * 1024 * 1024)
    throw Error("Choose a file smaller than 200 MB or paste its transcript.");
  progress("Decoding audio…");
  const ctx = new AudioContext({ sampleRate: 16000 });
  let audio;
  try {
    const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    audio = new Float32Array(decoded.length);
    for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
      const track = decoded.getChannelData(channel);
      for (let i = 0; i < audio.length; i++)
        audio[i] += track[i] / decoded.numberOfChannels;
    }
  } catch {
    throw Error("The browser couldn’t decode this audio. Try MP3 or WAV.");
  } finally {
    await ctx.close();
  }
  signal.throwIfAborted();
  progress("Loading Whisper on your device…");
  const worker = new Worker(new URL("./whisper.js", import.meta.url), {
    type: "module",
  });
  try {
    return await new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
      worker.onerror = () =>
        reject(
          Error(
            "Could not start Whisper. Try another browser or paste a transcript.",
          ),
        );
      worker.onmessage = ({ data }) => {
        if (data.progress) progress(data.progress);
        else if (data.error) reject(Error(data.error));
        else resolve(data.rows);
      };
      worker.postMessage({ audio, language }, [audio.buffer]);
    });
  } finally {
    worker.terminate();
  }
}
