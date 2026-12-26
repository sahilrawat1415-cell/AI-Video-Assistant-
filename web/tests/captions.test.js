import test from "node:test";
import assert from "node:assert/strict";
import handler from "../api/captions.js";
import { captions } from "../src/source.js";

const id = "VxVM9Q0fvvU";
async function request(ip, body = { id, lang: "en" }) {
  const res = {
    setHeader() {},
    end(value) {
      this.data = JSON.parse(value);
    },
  };
  await handler(
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://example.test",
        host: "example.test",
        "x-real-ip": ip,
      },
      body,
    },
    res,
  );
  return res;
}

function setKey(t, key) {
  const old = process.env.FREETRANSCRIPT_API_KEY;
  process.env.FREETRANSCRIPT_API_KEY = key;
  t.after(() => {
    if (old === undefined) delete process.env.FREETRANSCRIPT_API_KEY;
    else process.env.FREETRANSCRIPT_API_KEY = old;
  });
}

test("request sends only the validated ID and language to our server", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ transcript: [{ start: 42, text: "Caption." }] }),
  );
  const result = await captions(
    "https://youtube.com/live/" + id + "?si=private",
    "hi",
    new AbortController().signal,
  );
  const [url, opts] = mock.mock.calls[0].arguments;
  assert.equal(url, "/api/captions");
  assert.deepEqual(JSON.parse(opts.body), { id, lang: "hi" });
  assert.equal(result.rows[0].start, 42);
});

test("invalid input cannot trigger a provider lookup", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => {
    throw Error();
  });
  assert.equal(
    (await request("bad", { id: "https://example.test", lang: "en" }))
      .statusCode,
    400,
  );
  assert.equal(
    (await request("bad", { id, lang: "en&key=x" })).statusCode,
    400,
  );
  assert.equal(mock.mock.callCount(), 0);
});

test("direct captions use seconds, decode text and spend no provider credits", async (t) => {
  setKey(t, "test-only");
  const mock = t.mock.method(globalThis, "fetch", async (url) => {
    const path = new URL(url).pathname;
    if (path === "/watch")
      return new Response('{"INNERTUBE_API_KEY":"fixture"}');
    if (path === "/youtubei/v1/player")
      return Response.json({
        playabilityStatus: { status: "OK" },
        videoDetails: { title: "Memory", videoId: id },
        captions: {
          playerCaptionsTracklistRenderer: {
            captionTracks: [
              {
                languageCode: "en",
                baseUrl: "https://www.youtube.com/api/timedtext",
              },
            ],
          },
        },
      });
    if (path === "/api/timedtext")
      return new Response(
        '<transcript><text start="12.5" dur="1">One &amp; two</text></transcript>',
      );
    throw Error("Unexpected request");
  });
  const res = await request("direct");
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.data, {
    title: "Memory",
    language: "en",
    transcript: [{ start: 12.5, text: "One & two" }],
  });
  assert.equal(mock.mock.callCount(), 3);
  assert(
    !JSON.stringify(mock.mock.calls.map((c) => c.arguments)).includes(
      "test-only",
    ),
  );
});

test("blocked direct requests use only the server key for the backup", async (t) => {
  setKey(t, "test-only");
  const mock = t.mock.method(globalThis, "fetch", async (url) => {
    if (url.startsWith("https://www.youtube.com"))
      return new Response("", { status: 429 });
    return Response.json({
      title: "Title",
      language: "en",
      secret: "test-only",
      transcript: [
        { text: "Hello\nthere", start: 0 },
        { text: "bad", start: -1 },
      ],
    });
  });
  const res = await request("backup", { id, lang: "hi", key: "client-key" });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.data, {
    title: "Title",
    language: "en",
    transcript: [{ text: "Hello there", start: 0 }],
  });
  const [url, opts] = mock.mock.calls[1].arguments;
  assert.equal(
    url,
    "https://api.freetranscriptapi.com/v1/transcript?video_url=" +
      id +
      "&lang=hi",
  );
  assert.equal(opts.headers.Authorization, "Bearer test-only");
});

test("configuration, credits and unavailable captions have distinct errors", async (t) => {
  setKey(t, "");
  let status = 401;
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (url) =>
      new Response("private error", {
        status: url.startsWith("https://www.youtube.com") ? 429 : status,
      }),
  );
  assert.equal((await request("errors")).data.error, "backup_unconfigured");
  assert.equal(mock.mock.callCount(), 1);
  process.env.FREETRANSCRIPT_API_KEY = "test-only";
  for (const [upstream, code] of [
    [401, "backup_auth"],
    [402, "backup_credits"],
    [404, "no_captions"],
    [429, "rate_limit"],
    [500, "provider_unavailable"],
  ]) {
    status = upstream;
    assert.deepEqual((await request("errors")).data, { error: code });
  }
  assert.equal((await request("errors")).statusCode, 429);
});
