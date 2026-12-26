import { useState, useEffect, useRef } from "react";
import { Sparkles, Send, LoaderCircle } from "lucide-react";

function failure(err, device, key) {
  if (err.status === 429) return "Chat is busy. Please retry in a minute.";
  if (err.status === 401 && key)
    return "Groq rejected your personal key. Clear it in Settings to use default chat.";
  if (device)
    return "Your browser could not answer on device. Try the hosted chat.";
  return "I couldn’t generate an answer. Please try again or check your connection.";
}

export default function Chat({ rows, apiKey, renderLines, active }) {
  const [chat, setChat] = useState([]);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [deviceAvailable, setDeviceAvailable] = useState(false);
  const [device, setDevice] = useState(false);
  const job = useRef(null);
  useEffect(() => {
    globalThis.LanguageModel?.availability?.()
      .then((value) => setDeviceAvailable(value === "available"))
      .catch(() => {});
    return () => job.current?.abort();
  }, []);
  async function ask(e) {
    e.preventDefault();
    const q = question.trim();
    if (!q || pending) return;
    const { signal } = (job.current = new AbortController());
    setPending(q);
    setQuestion("");
    setError("");
    try {
      const { askVideo } = await import("./video-chat");
      signal.throwIfAborted();
      const turn = await askVideo({
        rows,
        question: q,
        chat,
        key: apiKey,
        signal,
        device,
      });
      if (!signal.aborted) setChat((old) => [...old, turn]);
    } catch (err) {
      if (!signal.aborted) {
        setQuestion(q);
        setError(failure(err, device, apiKey));
      }
    } finally {
      if (!signal.aborted) setPending("");
    }
  }
  if (!active) return null;
  return (
    <section className="chat">
      {!chat.length && !pending && (
        <div className="chat-start">
          <Sparkles />
          <h2>Ask about this video</h2>
          <p>Ask for an explanation, an example or practical steps.</p>
          <div className="prompts">
            {["What’s the main idea?", "How can I apply this?"].map(
              (prompt) => (
                <button key={prompt} onClick={() => setQuestion(prompt)}>
                  {prompt}
                </button>
              ),
            )}
          </div>
        </div>
      )}
      <div aria-live="polite">
        {chat.map((item, i) => (
          <article key={i}>
            <strong className="asked">{item.q}</strong>
            <p className="answer">{item.answer}</p>
            {item.refs.length > 0 && (
              <details>
                <summary>Sources ({item.refs.length})</summary>
                {renderLines(item.refs)}
              </details>
            )}
          </article>
        ))}
        {pending && (
          <article>
            <strong className="asked">{pending}</strong>
            <p role="status">
              <LoaderCircle className="spin" />
              Reading the video…
            </p>
          </article>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <form className="fields" onSubmit={ask}>
        <input
          className="field"
          aria-label="Question"
          value={question}
          disabled={!!pending}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            chat.length ? "Ask a follow-up…" : "Ask about this video…"
          }
          maxLength={800}
        />
        <button className="primary" disabled={!!pending || !question.trim()}>
          <Send />
          {pending ? "Thinking…" : "Ask"}
        </button>
      </form>
      <small>
        {device
          ? "Questions stay on this device."
          : apiKey
            ? "Questions and video text go directly to Groq."
            : "Questions, recent chat and video text go to Groq via Vercel."}
      </small>
      {deviceAvailable && (
        <label className="device-mode">
          <input
            type="checkbox"
            checked={device}
            disabled={!!pending}
            onChange={(e) => {
              setDevice(e.target.checked);
              setChat([]);
              setError("");
            }}
          />{" "}
          Answer on this device (switching clears chat)
        </label>
      )}
      {chat.length > 0 && (
        <button
          className="link"
          disabled={!!pending}
          onClick={() => {
            setChat([]);
            setError("");
          }}
        >
          Clear chat
        </button>
      )}
    </section>
  );
}
