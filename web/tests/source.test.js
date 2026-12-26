import test from "node:test";
import assert from "node:assert/strict";
import { videoId, parseText, transcript, captions } from "../src/source.js";
import { localBrief, indexPassages } from "../src/analysis.js";
test("video ID parsing is restricted to YouTube", () => {
  for (const s of [
    "jNQXAC9IVRw",
    "youtu.be/jNQXAC9IVRw?t=3",
    "youtube.com/live/jNQXAC9IVRw",
    "https://www.youtube.com/watch?list=x&v=jNQXAC9IVRw",
    "youtube.com/shorts/jNQXAC9IVRw",
    "www.youtube-nocookie.com/embed/jNQXAC9IVRw",
  ])
    assert.equal(videoId(s), "jNQXAC9IVRw");
  for (const s of [
    "https://evilyoutube.com/watch?v=jNQXAC9IVRw",
    "youtube.com/watch?v=bad",
    "youtube.com/playlist?list=jNQXAC9IVRw",
    "https://youtu.be/jNQXAC9IVRw/abc",
  ])
    assert.equal(videoId(s), null);
});
test("SRT and YouTube copy preserve timestamps and extract decisions", () => {
  const rows = parseText(
    "1\n01:01:01,000 --> 01:01:04,000\nWe decided to ship Friday.\n\n1:03:22\nPlease follow up.",
  );
  assert.match(transcript(rows), /\[01:03:22\] Please/);
  assert.match(localBrief(rows).key_decisions, /Friday/);
  assert.match(localBrief(rows).action_items, /follow/);
  const search = indexPassages(rows);
  assert.equal(rows[search("When do we ship?")[0]].start, 3661);
  assert.deepEqual(search("bananas"), []);
});
test("empty captions and quota errors are distinct", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ transcript: [] }),
  );
  const signal = new AbortController().signal;
  await assert.rejects(
    captions("jNQXAC9IVRw", "en", signal),
    /No accessible captions/,
  );
  mock.mock.mockImplementation(async () => new Response("", { status: 429 }));
  await assert.rejects(captions("jNQXAC9IVRw", "en", signal), /limit reached/);
});
