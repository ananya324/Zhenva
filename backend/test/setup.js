// Loaded first by every test: fake env + fake external services (no network, no DB, no Redis)
process.env.MONGODB_URI = "mongodb://fake";
process.env.GROQ_API_KEY = "fake";
process.env.TAVILY_API_KEY = "fake";
process.env.GROQ_RETRY_DELAY_MS = "1";
process.env.RATE_LIMIT_MAX = "1000";

const path = require("path");
const src = (p) => path.join(__dirname, "..", "src", p);

// ---- fake Groq ----
const groqState = { handler: null, calls: [] };
class FakeGroq {
  constructor() {
    this.chat = {
      completions: {
        create: async (params) => {
          groqState.calls.push(params);
          return { choices: [{ message: { content: await groqState.handler(params) } }] };
        },
      },
    };
    this.audio = { transcriptions: { create: async () => "fake transcript" } };
  }
}
require.cache[require.resolve("groq-sdk")] = { id: "groq-sdk", filename: "groq-sdk", loaded: true, exports: FakeGroq };

// ---- fake Tavily ----
const tavilyState = { handler: null, calls: 0 };
require.cache[require.resolve("@tavily/core")] = {
  id: "tavily", filename: "tavily", loaded: true,
  exports: { tavily: () => ({ search: async (q, o) => { tavilyState.calls++; return tavilyState.handler(q, o); } }) },
};

// ---- fake queue (Bull/Redis) ----
const queueState = { added: [], fail: false };
require.cache[src("workers/jobQueue.js")] = {
  id: "q", filename: src("workers/jobQueue.js"), loaded: true,
  exports: { videoQueue: { add: async (data) => { if (queueState.fail) throw new Error("redis down"); queueState.added.push(data); } } },
};

// ---- fake Mongo models ----
const Result = require("../src/models/Result.model");
const Job = require("../src/models/Job.model");
const db = { results: [], jobs: new Map() };
Result.findOne = async (q) => db.results.find((r) => Object.entries(q).every(([k, v]) => r[k] === v)) || null;
Result.create = async (doc) => { db.results.push(doc); return doc; };
let n = 0;
Job.create = async (doc) => { const _id = (++n).toString(16).padStart(24, "0"); const j = { _id, status: "pending", ...doc }; db.jobs.set(_id, j); return j; };
Job.findById = async (id) => db.jobs.get(String(id)) || null;
Job.findByIdAndUpdate = async (id, upd) => Object.assign(db.jobs.get(String(id)), upd);

// A "happy path" Groq: understands the prompts we send
function happyGroq(verdict = "FALSE") {
  return (params) => {
    const sys = params.messages[0].content;
    const user = typeof params.messages[params.messages.length - 1].content === "string" ? params.messages[params.messages.length - 1].content : "";
    if (sys.includes("extract specific, verifiable")) return '```json\n["Hot water kills all viruses"]\n```';
    if (sys.includes("decide if it contains")) return '["Hot water kills all viruses."]';
    if (sys.includes("professional fact-checker"))
      return `<think>hmm</think>{"verdict":"${verdict}","reason":"Hot water does not kill viruses in the body.","context":"","confidence":"HIGH","source_numbers":[1,9]}`;
    if (user.includes("Translate the values")) {
      const n = JSON.parse(user.slice(user.lastIndexOf("["), user.lastIndexOf("]") + 1)).length;
      return "```json\n" + JSON.stringify(Array.from({ length: n }, () => ({ reason: "गर्म पानी वायरस नहीं मारता।", context: "" }))) + "\n```";
    }
    throw new Error("unexpected prompt: " + sys.slice(0, 40));
  };
}
const goodSearch = async () => ({ results: [{ title: "WHO", content: "No.", url: "https://www.who.int/a" }, { title: "BBC", content: "No.", url: "https://www.bbc.com/b" }] });

function reset() {
  groqState.calls = []; groqState.handler = happyGroq();
  tavilyState.calls = 0; tavilyState.handler = goodSearch;
  queueState.added = []; queueState.fail = false;
  db.results.length = 0; db.jobs.clear();
}
reset();

module.exports = { groqState, tavilyState, queueState, db, happyGroq, goodSearch, reset };