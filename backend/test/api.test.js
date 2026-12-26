require("./setup");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const S = require("./setup");
const { app } = require("../src/index");
const { config } = require("../src/config");

let server, base;
before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => server.close());
beforeEach(() => S.reset());

const post = (path, body) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
const TEXT = "Drinking hot water kills all viruses in your body.";
const uploads = () => fs.readdirSync(config.uploadDir).filter((f) => !f.startsWith("."));

describe("POST /api/check/text", () => {
  test("validation errors are 400, not 500", async () => {
    for (const body of [{}, { text: "short" }, { text: 12345678901234 }, { text: ["a"] }, { text: TEXT, language: "klingon" }, { text: TEXT, language: { $ne: 1 } }, { text: "x".repeat(config.maxTextChars + 1) }]) {
      const r = await post("/api/check/text", body);
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 60));
      assert.ok((await r.json()).error);
    }
    assert.equal((await post("/api/check/text", "{bad json")).status, 400);
  });

  test("fresh check → verdict, explanation in language, only real sources, then cached", async () => {
    const r = await post("/api/check/text", { text: TEXT, language: "hindi" });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.source, "fresh");
    assert.equal(j.overallVerdict, "FALSE");
    assert.equal(j.overallExplanation, "गर्म पानी वायरस नहीं मारता।");
    assert.deepEqual(j.sources, ["https://www.who.int/a"]);
    assert.equal(S.db.results.length, 1);

    const before = S.groqState.calls.length;
    const j2 = await (await post("/api/check/text", { text: "  " + TEXT.toUpperCase() + " ", language: "hindi" })).json();
    assert.equal(j2.source, "cache");
    assert.equal(j2.overallVerdict, "FALSE");
    assert.equal(S.groqState.calls.length, before, "cache hit must not call Groq");
  });

  test("same text in another language reuses the verdict: one translation call, no search, no re-detection", async () => {
    const en = await (await post("/api/check/text", { text: TEXT, language: "english" })).json();
    assert.equal(en.source, "fresh");
    const searches = S.tavilyState.calls;
    S.groqState.calls = [];

    const hi = await (await post("/api/check/text", { text: TEXT, language: "hindi" })).json();
    assert.equal(hi.source, "cache-translated");
    assert.equal(hi.overallVerdict, en.overallVerdict);
    assert.equal(hi.overallExplanation, "गर्म पानी वायरस नहीं मारता।");
    assert.deepEqual(hi.sources, en.sources);
    assert.equal(S.tavilyState.calls, searches, "must not search again");
    assert.equal(S.groqState.calls.length, 1, "exactly one (translation) Groq call");
    assert.equal(S.db.results.length, 2);

    S.groqState.calls = [];
    assert.equal((await (await post("/api/check/text", { text: TEXT, language: "hindi" })).json()).source, "cache");
    assert.equal(S.groqState.calls.length, 0);
  });

  test("translation failure on reuse falls back to English and is not cached as Hindi", async () => {
    await post("/api/check/text", { text: TEXT, language: "english" });
    const base = S.happyGroq();
    S.groqState.handler = (p) => { if (String(p.messages.at(-1).content).includes("Translate the values")) throw new Error("x"); return base(p); };
    const j = await (await post("/api/check/text", { text: TEXT, language: "tamil" })).json();
    assert.equal(j.source, "cache-translated");
    assert.match(j.overallExplanation, /does not kill/);
    assert.equal(S.db.results.length, 1);
  });

  test("422 when no claims", async () => {
    S.groqState.handler = () => "[]";
    const r = await post("/api/check/text", { text: "Hello how are you my friend today" });
    assert.equal(r.status, 422);
  });

  test("search outage → UNVERIFIED answer that is NOT cached", async () => {
    S.tavilyState.handler = async () => { throw new Error("tavily down"); };
    const j = await (await post("/api/check/text", { text: TEXT })).json();
    assert.equal(j.overallVerdict, "UNVERIFIED");
    assert.equal(S.db.results.length, 0);
  });

  test("a Groq outage in the verdict step does not 500", async () => {
    const base = S.happyGroq();
    S.groqState.handler = (p) => { if (p.messages[0].content.includes("professional fact-checker")) throw new Error("groq 500"); return base(p); };
    const r = await post("/api/check/text", { text: TEXT });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).overallVerdict, "UNVERIFIED");
    assert.equal(S.db.results.length, 0);
  });

  test("DB write failure does not lose the answer", async () => {
    const Result = require("../src/models/Result.model");
    const orig = Result.create; Result.create = async () => { throw new Error("mongo"); };
    try { assert.equal((await post("/api/check/text", { text: TEXT })).status, 200); } finally { Result.create = orig; }
  });

  test("hard internal errors return generic 500 without leaking details", async () => {
    const Result = require("../src/models/Result.model");
    const orig = Result.findOne; Result.findOne = async () => { throw new Error("secret connection string"); };
    try {
      const r = await post("/api/check/text", { text: TEXT });
      assert.equal(r.status, 500);
      assert.doesNotMatch(JSON.stringify(await r.json()), /secret/);
    } finally { Result.findOne = orig; }
  });
});

describe("POST /api/check/image", () => {
  const form = (type, size = 100, lang = "english", field = "image") => {
    const f = new FormData();
    f.append("language", lang);
    f.append(field, new Blob([Buffer.alloc(size, 1)], { type }), "../../evil name.png");
    return f;
  };
  const send = (f) => fetch(base + "/api/check/image", { method: "POST", body: f });
  beforeEach(() => {
    const base = S.happyGroq();
    S.groqState.handler = (p) => (Array.isArray(p.messages[0].content) ? TEXT : base(p));
  });

  test("valid upload works and the file is deleted afterwards", async () => {
    const before = uploads().length;
    const r = await send(form("image/png"));
    assert.equal(r.status, 200);
    assert.equal((await r.json()).overallVerdict, "FALSE");
    assert.equal(uploads().length, before);
  });
  test("wrong type → 400", async () => { assert.equal((await send(form("application/pdf"))).status, 400); });
  test("too big → 413", async () => { assert.equal((await send(form("image/png", 5 * 1024 * 1024 + 10))).status, 413); });
  test("no file → 400", async () => { const f = new FormData(); f.append("language", "english"); assert.equal((await send(f)).status, 400); });
  test("bad language → 400 and no leftover file", async () => {
    const before = uploads().length;
    assert.equal((await send(form("image/png", 100, "zzz"))).status, 400);
    assert.equal(uploads().length, before);
  });
  test("image with no text → 422 and no leftover file", async () => {
    S.groqState.handler = () => "";
    const before = uploads().length;
    assert.equal((await send(form("image/jpeg"))).status, 422);
    assert.equal(uploads().length, before);
  });
  test("uploaded files are not publicly served", async () => {
    assert.equal((await fetch(base + "/uploads/anything.png")).status, 404);
  });
});

describe("video endpoints", () => {
  test("rejects bad urls / hosts / languages", async () => {
    for (const body of [{}, { url: 5 }, { url: "ftp://youtube.com/x" }, { url: "https://evil.com/?q=youtube.com" }, { url: "https://youtu.be/abcdefgh", language: "xx" }]) {
      assert.equal((await post("/api/check/video", body)).status, 400, JSON.stringify(body));
    }
    assert.equal(S.queueState.added.length, 0);
  });
  test("queues a job and reports status", async () => {
    const r = await post("/api/check/video", { url: "https://youtu.be/abcdefgh", language: "tamil" });
    const { jobId, status } = await r.json();
    assert.equal(status, "pending");
    assert.equal(S.queueState.added[0].jobId, jobId);
    assert.deepEqual(await (await fetch(`${base}/api/check/video/job/${jobId}`)).json(), { status: "pending" });
  });
  test("queue outage → 503 and job marked failed", async () => {
    S.queueState.fail = true;
    const r = await post("/api/check/video", { url: "https://youtu.be/abcdefgh" });
    assert.equal(r.status, 503);
    assert.equal([...S.db.jobs.values()][0].status, "failed");
  });
  test("unknown / malformed job id → 404 (not 500)", async () => {
    assert.equal((await fetch(`${base}/api/check/video/job/not-an-id`)).status, 404);
    assert.equal((await fetch(`${base}/api/check/video/job/${"0".repeat(24)}`)).status, 404);
  });
  test("worker processes a job end-to-end", async () => {
    // load the real worker with Bull/Redis faked
    const qpath = require.resolve("../src/workers/jobQueue");
    const saved = require.cache[qpath]; delete require.cache[qpath];
    const bullPath = require.resolve("bull"), redisPath = require.resolve("ioredis");
    const sb = require.cache[bullPath], sr = require.cache[redisPath];
    let handler;
    require.cache[bullPath] = { id: "b", filename: bullPath, loaded: true, exports: class { process(fn) { handler = fn; } on() {} } };
    require.cache[redisPath] = { id: "r", filename: redisPath, loaded: true, exports: class {} };
    const yt = require("youtube-transcript");
    const orig = yt.YoutubeTranscript.fetchTranscript;
    yt.YoutubeTranscript.fetchTranscript = async () => [{ text: "Hot water kills" }, { text: "all viruses &amp; germs." }];
    try {
      require("../src/workers/jobQueue");
      const job = await require("../src/models/Job.model").create({ inputType: "video", input: "u", language: "english" });
      await handler({ data: { jobId: job._id, url: "https://youtu.be/abcdefgh", language: "english" } });
      const done = S.db.jobs.get(job._id);
      assert.equal(done.status, "done");
      assert.equal(done.result.overallVerdict, "FALSE");
      assert.equal(done.result.inputType, "video");

      yt.YoutubeTranscript.fetchTranscript = async () => { throw new Error("no captions"); };
      const job2 = await require("../src/models/Job.model").create({ inputType: "video", input: "u", language: "english" });
      await handler({ data: { jobId: job2._id, url: "https://youtu.be/abcdefgh", language: "english" } });
      assert.equal(S.db.jobs.get(job2._id).status, "failed");
      assert.match(S.db.jobs.get(job2._id).error, /captions/);
    } finally {
      yt.YoutubeTranscript.fetchTranscript = orig;
      delete require.cache[qpath]; require.cache[qpath] = saved;
      require.cache[bullPath] = sb; require.cache[redisPath] = sr;
    }
  });
});

describe("misc", () => {
  test("health + 404", async () => {
    assert.equal((await (await fetch(base + "/health")).json()).status, "ok");
    assert.equal((await fetch(base + "/nope")).status, 404);
  });
  test("oversized JSON body rejected", async () => {
    assert.equal((await post("/api/check/text", { text: "x".repeat(200 * 1024) })).status, 413);
  });
});