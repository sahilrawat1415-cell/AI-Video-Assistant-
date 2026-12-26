import { env, pipeline } from "@huggingface/transformers";
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
self.onmessage = async ({ data: { audio, language } }) => {
  try {
    const model = await pipeline(
      "automatic-speech-recognition",
      "Xenova/whisper-tiny",
      {
        device: "wasm",
        dtype: "q8",
        progress_callback: (event) => {
          if (event.status === "progress" && event.file.endsWith(".onnx"))
            self.postMessage({
              progress:
                "Loading Whisper · " +
                event.file.split("/").pop().split("_")[0] +
                " " +
                Math.floor(event.progress) +
                "%",
            });
        },
      },
    );
    const rows = [];
    const size = 16000 * 30;
    for (let offset = 0; offset < audio.length; offset += size) {
      self.postMessage({
        progress:
          "Transcribing part " +
          (offset / size + 1) +
          " of " +
          Math.ceil(audio.length / size) +
          "…",
      });
      const result = await model(audio.subarray(offset, offset + size), {
        language,
        task: "transcribe",
        return_timestamps: true,
      });
      for (const chunk of result.chunks || []) {
        if (chunk.text.trim())
          rows.push({
            start: offset / 16000 + (chunk.timestamp?.[0] || 0),
            text: chunk.text.trim(),
          });
      }
    }
    self.postMessage(
      rows.length
        ? { rows }
        : {
            error:
              "Whisper could not detect speech. Check your file or paste a transcript.",
          },
    );
  } catch (error) {
    console.error(error);
    self.postMessage({
      error:
        "Whisper could not load or run. Check your network and available memory, or paste a transcript.",
    });
  }
};
