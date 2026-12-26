import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Library,
  PanelsTopLeft,
  Settings2,
  Link2,
  Clipboard,
  UploadCloud,
  FileText,
  Languages,
  ChevronDown,
  Sparkles,
  ArrowUpRight,
  ArrowLeft,
  Trash2,
  Search,
  Download,
  MessageSquareText,
  ListChecks,
  AlignLeft,
  Send,
  Clock3,
  X,
  CircleHelp,
  LoaderCircle,
  Play,
  Plus,
  LockKeyhole,
  Check,
} from "lucide-react";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/jetbrains-mono/500.css";
import "./style.css";
import demos from "./demos.json";
import { parseText, captions, transcript, formatTime } from "./source";
import { localBrief, retrieve, groq } from "./analysis";
import { transcribe } from "./speech";
import { Artwork } from "./Artwork";

const storeName = "ava.sessions.v1";
const modes = ["YouTube link", "Upload file", "Paste transcript"];
const examples = [
  "Building self-confidence",
  "Deep work & focus",
  "Clear communication",
];
function loadLibrary() {
  try {
    return JSON.parse(localStorage.getItem(storeName)) || [];
  } catch {
    return [];
  }
}

function App() {
  const [page, setPage] = useState("home"),
    [library, setLibrary] = useState(loadLibrary),
    [notice, setNotice] = useState("");
  const [popup, setPopup] = useState(""),
    [key, setKey] = useState(""),
    [session, setSession] = useState(null);
  const open = (data) => {
    setSession(data);
    setPage("result");
    window.scrollTo(0, 0);
  };
  function save(next) {
    try {
      localStorage.setItem(storeName, JSON.stringify(next));
      setNotice("");
    } catch {
      setNotice(
        "Browser storage unavailable or full. Download your transcript before leaving.",
      );
    }
    setLibrary(next);
  }
  function add(data) {
    const entry = { ...data, date: Date.now() };
    save([
      entry,
      ...library.filter((item) => !entry.id || item.id !== entry.id),
    ]);
    open(entry);
  }
  return (
    <>
      <header>
        <div className="bar">
          <button className="brand" onClick={() => setPage("home")}>
            <img src="/logo.svg" alt="" />
            AI Video Assistant
          </button>
          <nav>
            {[
              ["home", PanelsTopLeft, "Workspace"],
              ["library", Library, "Library"],
            ].map(([name, Icon, label]) => (
              <button
                key={name}
                aria-current={
                  (name === "home" ? page !== "library" : page === name)
                    ? "page"
                    : undefined
                }
                onClick={() => setPage(name)}
              >
                <Icon />
                {label}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button aria-label="Help" onClick={() => setPopup("help")}>
              <CircleHelp />
            </button>
            <button aria-label="Settings" onClick={() => setPopup("settings")}>
              <Settings2 />
            </button>
          </div>
        </div>
      </header>
      <main>
        {notice && <p role="alert">{notice}</p>}
        {page === "home" ? (
          <Home add={add} apiKey={key} open={open} />
        ) : page === "library" ? (
          <LibraryPage
            items={library}
            open={open}
            save={save}
            home={() => setPage("home")}
          />
        ) : (
          <Results
            entry={session}
            update={(brief) => {
              const updated = { ...session, ...brief, kind: "AI summary" };
              setSession(updated);
              save(
                library.map((item) =>
                  item.date === updated.date ? updated : item,
                ),
              );
            }}
            apiKey={key}
            home={() => setPage("home")}
            settings={() => setPopup("settings")}
          />
        )}
      </main>
      {popup && (
        <Popup
          name={popup}
          apiKey={key}
          save={setKey}
          close={() => setPopup("")}
        />
      )}
    </>
  );
}

function Home({ add, apiKey, open }) {
  const [mode, setMode] = useState(0),
    [url, setUrl] = useState(""),
    [language, setLanguage] = useState("en");
  const [file, setFile] = useState(null),
    [text, setText] = useState(""),
    [progress, setProgress] = useState(""),
    [error, setError] = useState("");
  const job = useRef(null),
    input = useRef(null);
  useEffect(() => () => job.current?.abort(), []);
  async function run(e) {
    e.preventDefault();
    const controller = (job.current = new AbortController()),
      signal = controller.signal;
    setError("");
    try {
      setProgress("Fetching captions…");
      let source;
      if (!mode) source = await captions(url, language, signal);
      if (mode === 1) {
        const rows = await transcribe(file, language, signal, setProgress);
        source = { title: file.name, rows, language };
      }
      if (mode === 2) {
        const rows = parseText(text);
        source = { title: rows[0].text.slice(0, 68), rows, language };
      }
      signal.throwIfAborted();
      let brief = localBrief(source.rows),
        kind = "Transcript highlights";
      if (apiKey) {
        setProgress("Generating brief…");
        try {
          brief = await groq(apiKey, source.rows, "", signal);
          kind = "AI summary";
        } catch {
          kind = "Groq unavailable · Showing transcript highlights";
        }
      }
      signal.throwIfAborted();
      add({ ...source, ...brief, kind });
    } catch (err) {
      if (!signal.aborted) setError(err.message);
    } finally {
      if (job.current === controller) setProgress("");
    }
  }
  async function paste() {
    try {
      setUrl(await navigator.clipboard.readText());
      setError("");
    } catch {
      input.current.focus();
      setError(
        "Clipboard access unavailable. Paste the link directly into the field.",
      );
    }
  }
  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Turn videos into
            <br />
            <span>
              clear insights
              <svg
                viewBox="0 0 300 16"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  fill="#ffbd21"
                  d="M1 12Q125 -8 294 7Q304 11 295 12Q145 6 5 16Z"
                />
              </svg>
              .
            </span>
          </h1>
          <p>
            Get summaries, searchable transcripts, and answers
            <br className="wide" /> grounded in your video.
          </p>
        </div>
        <img src="/assistant.svg" alt="" />
      </section>
      <form onSubmit={run} className="console panel">
        <fieldset disabled={!!progress}>
          <div className="tabs">
            {modes.map((name, i) => {
              const Icon = [null, UploadCloud, FileText][i];
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={mode === i}
                  onClick={() => {
                    setMode(i);
                    setError("");
                  }}
                >
                  {Icon ? (
                    <Icon />
                  ) : (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <rect
                        fill="#ef2929"
                        x="0"
                        y="4"
                        width="24"
                        height="16"
                        rx="5"
                      />
                      <path fill="white" d="M10 8v8l6-4Z" />
                    </svg>
                  )}
                  {name}
                </button>
              );
            })}
          </div>
          <div className="fields">
            {!mode && (
              <div className="url field">
                <Link2 />
                <input
                  ref={input}
                  aria-label="YouTube URL"
                  autoComplete="off"
                  placeholder="Paste a YouTube link here…"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    setError("");
                  }}
                />
                <button type="button" onClick={paste} aria-label="Paste link">
                  <Clipboard />
                  Paste
                </button>
              </div>
            )}
            {mode === 1 && (
              <label
                className="file field"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  setFile(e.dataTransfer.files[0]);
                  setError("");
                }}
              >
                <UploadCloud />
                <span>{file?.name || "Drop a file or choose from device"}</span>
                <input
                  aria-label="Media file"
                  type="file"
                  accept="audio/*,video/*"
                  onChange={(e) => {
                    setFile(e.target.files[0]);
                    setError("");
                  }}
                />
              </label>
            )}
            {mode === 2 && (
              <textarea
                aria-label="Transcript"
                placeholder="Paste your transcript, with or without timestamps…"
                className="field"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError("");
                }}
              />
            )}
            {mode !== 2 && (
              <label className="language field">
                <Languages />
                <select
                  aria-label="Preferred language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                >
                  <option value="en">English</option>
                  <option value="hi">Hinglish</option>
                </select>
                <ChevronDown />
              </label>
            )}
            <button className="primary" type="submit">
              {progress ? <LoaderCircle className="spin" /> : <Sparkles />}
              Analyse video
            </button>
          </div>
        </fieldset>
        {progress ? (
          <div role="status">
            <span>{progress}</span>
            <button
              className="link"
              type="button"
              onClick={() => job.current.abort()}
            >
              Cancel
            </button>
          </div>
        ) : error ? (
          <div role="alert">{error}</div>
        ) : (
          <small>
            {
              [
                "Public YouTube videos with captions · Video IDs are sent to FreeTranscriptAPI",
                "MP4, WebM, MP3 or WAV up to 200 MB · Whisper downloads on first use and runs locally",
                "Plain text, SRT or VTT · Timestamps are optional",
              ][mode]
            }
          </small>
        )}
      </form>
      <section className="samples">
        <h2>Try a sample</h2>
        <div className="cards">
          {demos.map(({ transcript: raw, ...demo }, i) => {
            const rows = parseText(raw);
            return (
              <button
                key={i}
                className={"sample sample" + i}
                onClick={() => open({ ...demo, rows, kind: "Sample session" })}
              >
                <Artwork index={i} />
                <div>
                  <strong>{examples[i]}</strong>
                  <small>
                    <Clock3 />
                    {formatTime(rows.at(-1).start)}
                    <span>·</span>
                    {i === 2 ? "Hinglish" : "English"}
                  </small>
                </div>
                <ArrowUpRight />
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}

function LibraryPage({ items, open, save, home }) {
  const [q, setQ] = useState("");
  const results = items.filter((i) =>
    i.title.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <section className="page">
      <div className="title">
        <h1>Library</h1>
        <button className="primary" onClick={home}>
          <Plus />
          New analysis
        </button>
      </div>
      <p>Saved in this browser on this device.</p>
      <label className="field">
        <Search />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search sessions"
          aria-label="Search sessions"
        />
      </label>
      {results.map((entry) => (
        <div className="panel row" key={entry.date}>
          <button onClick={() => open(entry)}>
            <strong>{entry.title}</strong>
            <small>{new Date(entry.date).toLocaleString()}</small>
          </button>
          <button
            aria-label={"Delete " + entry.title}
            onClick={() => {
              if (confirm("Delete this session from this browser?"))
                save(items.filter((i) => i.date !== entry.date));
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {!results.length && (
        <p>
          {items.length
            ? "No matching sessions."
            : "Your next analysis will appear here."}
        </p>
      )}
    </section>
  );
}

function Popup({ name, apiKey, save, close }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="title">
        <h2>{name === "help" ? "Using the workspace" : "Settings"}</h2>
        <button onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      {name === "help" ? (
        <>
          <p>
            Paste a public YouTube link, Short, or replay. English and Hinglish
            select preferred captions. If unavailable, the original language may
            be returned.
          </p>
          <p>
            FreeTranscriptAPI receives the video ID and language. It allows 20
            requests per hour per IP. For missing captions, copy the text from
            YouTube’s “Show transcript” or use a file you have permission to
            process.
          </p>
          <p>
            Media stays in your browser. The first upload downloads a
            multilingual Whisper model. Use short clips on devices with limited
            memory.
          </p>
          <p>
            The library is stored locally. Settings lets you enable optional
            Groq summaries and chat.
          </p>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(e.target.key.value.trim());
            close();
          }}
        >
          <h3>AI summaries and chat</h3>
          <p>
            By default, the app extracts highlights and finds matching passages
            on your device. Add a personal{" "}
            <a
              href="https://console.groq.com/keys"
              target="_blank"
              rel="noreferrer"
            >
              Groq key
            </a>{" "}
            to send transcript excerpts and questions directly to Groq for
            generated answers. Your Groq usage limits apply.
          </p>
          <label>
            Groq API key
            <input
              className="field"
              type="password"
              name="key"
              defaultValue={apiKey}
              autoComplete="off"
              placeholder="Optional"
            />
          </label>
          <small>
            <LockKeyhole />
            Kept in memory until refresh. Clear to disable.
          </small>
          <button className="primary">
            <Check />
            Save settings
          </button>
        </form>
      )}
    </dialog>
  );
}

function VideoPlayer({ id, title, position, play }) {
  return (
    <aside className="video-side">
      <div className="video-frame">
        {position ? (
          <iframe
            key={position.request}
            title={title}
            src={
              "https://www.youtube-nocookie.com/embed/" +
              id +
              "?autoplay=1&playsinline=1&start=" +
              position.seconds
            }
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button aria-label="Play video" onClick={() => play(0)}>
            <img
              src={"https://i.ytimg.com/vi/" + id + "/hqdefault.jpg"}
              alt=""
              referrerPolicy="no-referrer"
            />
            <span>
              <Play fill="currentColor" />
            </span>
          </button>
        )}
      </div>
      <div className="video-meta">
        <small>
          <Clock3 />
          {position
            ? "Selected " + formatTime(position.seconds)
            : "Select a timestamp to play"}
        </small>
        <a
          href={"https://youtu.be/" + id + "?t=" + (position?.seconds ?? 0)}
          target="_blank"
          rel="noreferrer"
        >
          YouTube <ArrowUpRight />
        </a>
      </div>
    </aside>
  );
}

function CitedText({ id, text }) {
  if (!id) return <p>{text}</p>;
  return (
    <p>
      {text.split(/(\[(?:\d+:)?\d+:\d{2}\])/g).map((part, i) => {
        if (i % 2 === 0) return part;
        const seconds = part
          .slice(1, -1)
          .split(":")
          .reduce((s, v) => s * 60 + Number(v), 0);
        return (
          <a
            className="citation"
            key={i}
            href={
              "https://www.youtube.com/watch?v=" + id + "&t=" + seconds + "s"
            }
            target="_blank"
            rel="noreferrer"
          >
            {part}
          </a>
        );
      })}
    </p>
  );
}

function Results({ entry, apiKey, home, settings, update }) {
  const [error, setError] = useState("");
  async function generate() {
    if (!apiKey) return settings();
    const { signal } = (job.current = new AbortController());
    setBusy(true);
    setError("");
    try {
      const brief = await groq(apiKey, rows, "", signal);
      if (!signal.aborted) update(brief);
    } catch (e) {
      if (!signal.aborted)
        setError(
          e.message.includes("Groq")
            ? e.message
            : "Could not generate a brief. Please retry.",
        );
    } finally {
      setBusy(false);
    }
  }
  const [tab, setTab] = useState(0),
    [search, setSearch] = useState(""),
    [question, setQuestion] = useState(""),
    [chat, setChat] = useState([]),
    [busy, setBusy] = useState(false);
  const job = useRef(null);
  useEffect(() => () => job.current?.abort(), []);
  const { rows, id } = entry;
  const [position, setPosition] = useState(null);
  const workspace = useRef(null);
  function play(seconds) {
    setPosition((prev) => ({ seconds, request: (prev?.request ?? 0) + 1 }));
    const top = workspace.current.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight / 2)
      workspace.current.scrollIntoView({ block: "start" });
  }
  function onCitation(event) {
    if (!id || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    const link = event.target.closest("a.citation, .segment a");
    if (!link) return;
    event.preventDefault();
    play(parseInt(new URL(link.href).searchParams.get("t"), 10));
  }
  const lines = rows.filter((r) =>
    r.text.toLowerCase().includes(search.toLowerCase()),
  );
  async function ask(e) {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    const { signal } = (job.current = new AbortController());
    setBusy(true);
    setQuestion("");
    const refs = retrieve(rows, q);
    let answer = refs.length
      ? "Matching transcript passages"
      : "No matching passages. Try a keyword from the transcript.";
    if (apiKey) {
      try {
        answer = await groq(apiKey, rows, q, signal);
      } catch {
        answer = "Groq unavailable. Showing matching passages.";
      }
    }
    if (!signal.aborted) {
      setChat((old) => [...old, { q, answer, refs }]);
      setBusy(false);
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([transcript(rows)], { type: "text/plain" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "transcript.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const renderLines = (list) =>
    list.map((r, i) => (
      <div key={i} className="segment">
        {r.start != null &&
          (id ? (
            <a
              target="_blank"
              rel="noreferrer"
              href={
                "https://www.youtube.com/watch?v=" +
                id +
                "&t=" +
                Math.floor(r.start) +
                "s"
              }
            >
              {formatTime(r.start)}
            </a>
          ) : (
            <code>{formatTime(r.start)}</code>
          ))}
        <span>{r.text}</span>
      </div>
    ));
  return (
    <section className={id ? "page watch" : "page"}>
      <button className="link" onClick={home}>
        <ArrowLeft />
        New analysis
      </button>
      <h1>{entry.title}</h1>
      <small>
        {entry.kind} ·{" "}
        {rows
          .reduce((n, r) => n + r.text.split(/\s+/).length, 0)
          .toLocaleString()}{" "}
        words{" "}
      </small>
      <div ref={workspace} className={id ? "watch-grid" : ""}>
        {id && (
          <VideoPlayer
            id={id}
            title={entry.title}
            position={position}
            play={play}
          />
        )}
        <div className="panel results" onClick={onCitation}>
          <div className="tabs">
            {["Overview", "Insights", "Transcript", "Chat"].map((label, i) => {
              const Icon = [AlignLeft, ListChecks, FileText, MessageSquareText][
                i
              ];
              return (
                <button
                  key={label}
                  onClick={() => setTab(i)}
                  aria-pressed={tab === i}
                >
                  <Icon />
                  {label}
                </button>
              );
            })}
          </div>
          {tab === 0 && (
            <>
              <h2>
                {entry.kind.includes("highlights")
                  ? "Transcript highlights"
                  : "Executive summary"}
              </h2>
              <CitedText text={entry.summary} id={id} />
              {entry.kind.includes("highlights") && (
                <>
                  <button className="link" onClick={generate} disabled={busy}>
                    <Sparkles />
                    {apiKey
                      ? "Generate AI summary"
                      : "Set up Groq for an AI summary"}
                  </button>
                  {error && <p role="alert">{error}</p>}
                </>
              )}
            </>
          )}
          {tab === 1 &&
            [
              ["Action items", "action_items"],
              ["Key decisions", "key_decisions"],
              ["Open questions", "open_questions"],
            ].map(([label, field]) => (
              <section key={field}>
                <h3>{label}</h3>
                <CitedText
                  id={id}
                  text={entry[field] || "No explicit matches found."}
                />
              </section>
            ))}
          {tab === 2 && (
            <>
              <div className="fields">
                <label className="field">
                  <Search />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search transcript"
                    aria-label="Search transcript"
                  />
                </label>
                <button className="primary" onClick={download}>
                  <Download />
                  Download TXT
                </button>
              </div>
              {lines.length ? renderLines(lines) : <p>No matching lines.</p>}
            </>
          )}
          {tab === 3 && (
            <>
              {!apiKey && (
                <p>
                  Find relevant passages by keyword.{" "}
                  <button className="link" onClick={settings}>
                    Enable Groq for generated answers
                  </button>
                </p>
              )}
              {chat.map((item, i) => (
                <article key={i}>
                  <strong>{item.q}</strong>
                  <CitedText id={id} text={item.answer} />
                  {renderLines(item.refs)}
                </article>
              ))}
              <form className="fields" onSubmit={ask}>
                <input
                  className="field"
                  aria-label="Question"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask about this video…"
                  maxLength={800}
                />
                <button className="primary" disabled={busy || !question.trim()}>
                  <Send />
                  {busy ? "Thinking…" : "Ask"}
                </button>
              </form>
              {chat.length > 0 && (
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => setChat([])}
                >
                  Clear chat
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
createRoot(document.getElementById("root")).render(<App />);
