import test from "node:test";
import assert from "node:assert/strict";
import chat from "../api/chat.js";
import { prepareChat, validChat, askVideo } from "../src/video-chat.js";

const rows = [
  { start: 10, text: "Building associations helps recall." },
  {
    start: 32,
    text: "For example, link a new name to a person you already know.",
  },
];
const question = "How can I improve my memory?";
const { payload } = prepareChat(rows, question, []);

function request(overrides = {}) {
  const req = {
    method: "POST",
    headers: {
      host: "example.test",
      origin: "https://example.test",
      "content-type": "application/json",
    },
    body: payload,
    ...overrides,
  };
  const res = {
    setHeader() {},
    end(data) {
      this.data = JSON.parse(data);
    },
  };
  return chat(req, res).then(() => res);
}

test("chat context includes the explanation next to a keyword and bounds follow-up history", () => {
  const long = Array.from({ length: 450 }, (_, i) => ({
    start: i * 4,
    text: "This is another sentence used to pad a long transcript.",
  }));
  long[308] = { start: 1232, text: "The technique is called association." };
  long[309] = { start: 1236, text: "Link the name to an old friend." };
  const history = Array.from({ length: 4 }, () => ({
    q: "Explain association",
    answer: "Connect the ideas.",
  }));
  const { payload } = prepareChat(long, "Can you give an example?", history);
  assert(validChat(payload));
  assert.equal(payload.history.length, 2);
  assert(payload.passages.includes(long[309].text));
  assert(!validChat({ ...payload, question: " " }));
  assert(!validChat({ ...payload, passages: ["a".repeat(25000)] }));
});

test("repeated questions reuse only the current video's passages and timestamps", () => {
  const makeRows = (topic, start) =>
    Array.from({ length: 300 }, (_, i) => ({
      start: i + start,
      text:
        i === 173
          ? "The example explains " + topic + "."
          : "A separate topic has its own explanation here.",
    }));
  const first = makeRows("retrieval", 0);
  const second = makeRows("analysis", 1000);
  for (const [rows, topic] of [
    [first, "retrieval"],
    [second, "analysis"],
    [first, "retrieval"],
  ]) {
    const { payload, evidence } = prepareChat(rows, "Explain " + topic, []);
    assert(validChat(payload));
    assert.deepEqual(
      evidence.find((row) => row.text.includes(topic)),
      rows[173],
    );
    assert(
      evidence.every(
        (row) => row.start >= rows[0].start && row.start <= rows.at(-1).start,
      ),
    );
  }
});

test("chat returns an explanation, mapping only real source IDs to timestamps", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              answer: "Use a familiar name as a clue.",
              sources: [1, 1, 15, -1, "0"],
            }),
          },
        },
      ],
    }),
  );
  const result = await askVideo({
    rows,
    question,
    chat: [],
    key: "test-only",
    signal: new AbortController().signal,
  });
  assert.equal(result.answer, "Use a familiar name as a clue.");
  assert.deepEqual(result.refs, [rows[1]]);
  assert.match(
    JSON.parse(mock.mock.calls[0].arguments[1].body).messages[0].content,
    /own words/,
  );
});

test("hosted route rejects cross-origin requests and malformed input", async () => {
  assert.equal((await request({ method: "GET" })).statusCode, 405);
  assert.equal(
    (
      await request({
        headers: {
          origin: "https://other.test",
          host: "example.test",
          "content-type": "application/json",
        },
      })
    ).statusCode,
    403,
  );
  assert.equal((await request({ body: { question } })).statusCode, 400);
});

test("server owns its key and does not expose provider errors or substitute transcript text", async (t) => {
  const key = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "server-only";
  t.after(() => {
    if (key === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = key;
  });
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("private upstream error", { status: 401 }),
  );
  const res = await request({
    body: { ...payload, model: "other", key: "client-controlled" },
  });
  assert.equal(res.statusCode, 502);
  assert.deepEqual(res.data, { error: "Unable to generate an answer" });
  const opts = mock.mock.calls[0].arguments[1];
  assert.equal(opts.headers.Authorization, "Bearer server-only");
  assert(!opts.body.includes("client-controlled"));
});
