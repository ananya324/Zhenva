# Zhenva — AI-Powered Fact-Checking for India

Zhenva is a fact-checking web app built for non-tech-savvy Indian users. Paste a WhatsApp forward, upload a screenshot, or drop a video link, and get a clear verdict in your own language, with audio playback.

![status](https://img.shields.io/badge/stack-React%20%7C%20Express%20%7C%20MongoDB%20%7C%20Groq-orange)

---

## The Problem

Every day, millions of Indians receive misinformation through WhatsApp forwards, Instagram reels and Facebook posts. Younger users can check claims with AI tools; older and less tech-savvy users have no easy way to. Zhenva is a one-step answer: paste content, get a verified verdict, understand it in your language.

---

## Features

- **Text, image and video checking.** Paste a message or headline, upload a screenshot (text is read from the image), or paste a YouTube, Instagram or Facebook link.
- **6 languages:** English, Hindi, Bengali, Tamil, Telugu, Marathi.
- **Audio playback** of the explanation (browser text-to-speech).
- **Trusted sources only:** evidence comes from WHO, PIB, BBC, NDTV, BoomLive and similar sites. Cited links always come from the real search results, never from model-written URLs.
- **Four honest verdicts:** TRUE, FALSE, MISLEADING, UNVERIFIED. With no evidence, the answer is UNVERIFIED, not a guess.
- **Verdict and extra context kept separate**, so an explanation can't contradict its own verdict.
- **Two-pass claim detection** that catches claims a single pass misses, with claims normalised to English for better search.
- **Smart caching:** a viral forward is checked once; everyone after gets it instantly, even in a different language.
- **Protected free-tier quotas:** rate limiting, retries that honour Groq's `Retry-After`, and trimmed evidence.

---

## How It Works

### System architecture

```mermaid
flowchart LR
    U["User<br/>React + Vite"] -->|"HTTPS"| API["Express API<br/>rate limit, validation"]
    API --> RC["runCheck pipeline"]
    API -->|"video: add job"| Q[("Redis<br/>Bull queue")]
    Q --> W["Video worker"]
    W --> RC
    RC <-->|"cache + jobs"| M[("MongoDB<br/>Result, Job")]
    RC --> G["Groq<br/>Qwen 3.8, Whisper"]
    RC --> T["Tavily<br/>trusted-domain search"]
    API -->|"images"| V["Groq Vision<br/>OCR"]
    W -->|"captions / audio"| Y["YouTube transcript<br/>yt-dlp + Whisper"]
```

Redis is used **only** for the video job queue. Cached verdicts live in MongoDB.

### Request flow with caching

```mermaid
flowchart TD
    A["Input: text, image or video"] --> B["Adapter turns input into text<br/>image: Groq Vision OCR<br/>video: transcript"]
    B --> C["Normalise + SHA-256 hash"]
    C --> D{"Cached for this<br/>hash and language?"}
    D -->|"yes"| R1["Return cached result<br/>source: cache"]
    D -->|"no"| E{"Cached in any<br/>other language?"}
    E -->|"yes"| F["Translate explanations only<br/>1 Groq call, save for new language"]
    F --> R2["Return result<br/>source: cache-translated"]
    E -->|"no"| G["Claim detection, 2 passes"]
    G --> H["For each claim, in parallel:<br/>Tavily search, then Groq verdict"]
    H --> I["Translate explanation if not English"]
    I --> J["Format overall result"]
    J --> K{"Any failure or<br/>all UNVERIFIED?"}
    K -->|"no"| L[("Save to MongoDB<br/>TTL 24 h")]
    K -->|"yes"| M2["Do NOT cache"]
    L --> R3["Return result<br/>source: fresh"]
    M2 --> R3
```

### Claim detection and verification

```mermaid
flowchart LR
    T["Text"] --> P1["Pass 1: whole text<br/>Groq extracts claims"]
    T --> S["Split into sentences"]
    S --> P2["Pass 2: Groq classifies<br/>each sentence"]
    P1 --> MG["Merge + remove near-duplicates<br/>max 5 claims"]
    P2 --> MG
    MG --> CL["Claims, always in English"]
    CL --> SR["Tavily: trusted domains only"]
    SR --> EV{"Evidence found?"}
    EV -->|"no"| UV["UNVERIFIED"]
    EV -->|"yes"| VD["Groq verdict:<br/>reason, context, confidence,<br/>source numbers"]
    VD --> OV["Worst verdict wins<br/>FALSE > MISLEADING > UNVERIFIED > TRUE"]
    UV --> OV
```

If one pass or one claim fails, the others still complete.

### Video jobs (asynchronous)

```mermaid
sequenceDiagram
    participant UI as Frontend
    participant API as Express API
    participant DB as MongoDB
    participant Q as Redis / Bull
    participant W as Worker
    UI->>API: POST /api/check/video
    API->>DB: create Job (pending)
    API->>Q: add job
    API-->>UI: jobId
    loop every 3 s, max 5 min
        UI->>API: GET /api/check/video/job/:id
        API->>DB: read Job
        API-->>UI: pending / processing / done / failed
    end
    Q->>W: job
    W->>DB: status = processing
    W->>W: transcript (YouTube captions or yt-dlp + Whisper)
    W->>W: runCheck (cache, claims, verdicts)
    W->>DB: status = done + result
```

---

## Tech Stack

### Backend
| Layer | Tool |
|---|---|
| Framework | Express.js (Node.js 20+, CommonJS) |
| Database + cache | MongoDB Atlas (results with a 24 h TTL, job status) |
| Queue | Redis (Upstash) + Bull, video jobs only |
| AI | Groq: `qwen/qwen3.8-27b` for text and image reading, `whisper-large-v3` for audio |
| Web search | Tavily API, restricted to trusted domains |
| Video | `youtube-transcript` + `yt-dlp` (needs `ffmpeg`) |
| Protection | helmet, CORS, `express-rate-limit` |
| Tests | Node's built-in test runner |

### Frontend
| Layer | Tool |
|---|---|
| Framework | React 19 + Vite |
| Styling | Tailwind CSS |
| Icons | Lucide React |
| HTTP | Axios |
| Audio | Web Speech API (browser built-in) |
| Tests | Vitest + Testing Library |

---

## Project Structure

```
zhenva/
├── backend/
│   ├── src/
│   │   ├── index.js              # Express app, middleware, rate limit, error handler
│   │   ├── config.js             # env vars, limits, supported languages
│   │   ├── utils.js              # HttpError, input hashing, safe file removal
│   │   ├── routes/               # text, image, video routes
│   │   ├── controllers/          # validation + HTTP only
│   │   ├── pipeline/
│   │   │   ├── runCheck.js       # cache lookup, language reuse, pipeline, cache save
│   │   │   ├── claimDetector.js  # two-pass claim extraction + dedupe
│   │   │   ├── verifier.js       # search + verdict per claim (failure-tolerant)
│   │   │   └── formatter.js      # overall verdict, explanation, context, sources
│   │   ├── adapters/             # imageAdapter (OCR), videoAdapter (transcripts)
│   │   ├── services/             # groqService, searchService (Tavily)
│   │   ├── workers/jobQueue.js   # Bull queue + video worker
│   │   └── models/               # Result (cache), Job
│   ├── test/                     # unit + API tests with mocked services
│   └── uploads/                  # temporary image/audio files (auto-deleted)
└── frontend/
    └── src/
        ├── pages/                # Landing, Home, Result
        ├── components/           # inputs, tabs, audio player, sources, loader
        ├── hooks/                # useLanguage, useJobPoller
        ├── services/api.js       # axios calls
        ├── utils/                # translations (6 languages), speech
        └── __tests__/            # frontend tests
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- MongoDB Atlas account (free tier)
- Upstash Redis account (free tier), for video jobs
- Groq API key, Tavily API key (both have free tiers)
- `yt-dlp` and `ffmpeg` installed, for Instagram and Facebook links

```bash
# Windows
winget install yt-dlp
winget install ffmpeg
```

### Backend

```bash
cd backend
npm install
```

Create `backend/.env`:

```env
PORT=5000
MONGODB_URI=mongodb+srv://your_atlas_connection_string
REDIS_URL=rediss://default:xxxxx@xxxx.upstash.io:6379
GROQ_API_KEY=your_groq_key
TAVILY_API_KEY=your_tavily_key

# optional
GROQ_TEXT_MODEL=qwen/qwen3.8-27b       # change if Groq retires a model
GROQ_VISION_MODEL=qwen/qwen3.8-27b
CORS_ORIGIN=https://your-frontend.vercel.app   # comma-separated, default *
RATE_LIMIT_MAX=60                      # POST checks per IP per 15 minutes
NODE_ENV=production                    # on Render
```

| Variable | Where to get it |
|---|---|
| `MONGODB_URI` | cloud.mongodb.com → Connect → Drivers |
| `REDIS_URL` | upstash.com → Create Database (use the `rediss://` URL) |
| `GROQ_API_KEY` | console.groq.com → API Keys |
| `TAVILY_API_KEY` | app.tavily.com → API Keys |

```bash
npm run dev
```

You should see `MongoDB connected` and `Server running on port 5000`.

### Frontend

```bash
cd frontend
npm install
```

Create `frontend/.env`:

```env
VITE_API_URL=http://localhost:5000/api
```

```bash
npm run dev      # http://localhost:5173
```

`vite.config.js` has `host: true`, so you can open the Network URL on a phone on the same Wi-Fi.

### Run the tests

```bash
cd backend  && npm test    # all external services mocked; no keys, DB or Redis needed
cd frontend && npm test
```

---

## API Reference

### `POST /api/check/text`
```json
{ "text": "Drinking hot water kills all viruses.", "language": "hindi" }
```
Text must be 10 to 5000 characters. `language` must be one of the six supported codes.

### `POST /api/check/image`
```
Content-Type: multipart/form-data
language: "tamil"
image:    <file>      (JPG, PNG, WEBP, max 5 MB)
```

### `POST /api/check/video`
```json
{ "url": "https://www.youtube.com/watch?v=xxxxx", "language": "telugu" }
```
Returns a `jobId` straight away. Poll for the result:

### `GET /api/check/video/job/:jobId`
```json
{ "status": "pending" | "processing" | "done" | "failed" }
```
`done` includes `result`; `failed` includes `error`.

### `GET /health`
```json
{ "status": "ok", "mongo": "connected" }
```

### Errors

| Status | Meaning |
|---|---|
| 400 | Bad input: short text, unsupported language, bad URL, wrong file type |
| 404 | Unknown job id or route |
| 413 | Image over 5 MB, or request body too large |
| 422 | No verifiable claims found, or no text in the image |
| 429 | Rate limit reached |
| 503 | Video queue unavailable |

### Response shape

All three input types return the same structure:

```json
{
  "source": "fresh",
  "overallVerdict": "TRUE",
  "emoji": "✅",
  "color": "green",
  "language": "hindi",
  "inputType": "text",
  "overallExplanation": "योजना का लक्ष्य 1 करोड़ घरों में रूफटॉप सोलर लगाना है...",
  "additionalContext": "पात्र परिवारों को सब्सिडी और हर महीने 300 यूनिट तक मुफ्त बिजली मिलती है।",
  "sources": ["https://www.who.int/...", "https://www.bbc.com/hindi/..."],
  "checkedAt": "2026-12-26T12:00:00.000Z"
}
```

`source` is `fresh`, `cache` (same text and language) or `cache-translated` (same text, new language).
`additionalContext` is optional extra information; it never changes or contradicts the verdict.

---

## Supported Languages

| Code | Language | Script |
|---|---|---|
| `english` | English | Latin |
| `hindi` | हिंदी | Devanagari |
| `bengali` | বাংলা | Bengali |
| `tamil` | தமிழ் | Tamil |
| `telugu` | తెలుగు | Telugu |
| `marathi` | मराठी | Devanagari |

---

## Verdicts

| Verdict | Meaning |
|---|---|
| TRUE | What the claim says is accurate. Leaving out extra details is fine. |
| FALSE | The claim is wrong according to the evidence. |
| MISLEADING | Partly true, but leaves out something that changes how it is understood, or could cause harm if believed as stated. |
| UNVERIFIED | The trusted sources don't settle it, or there was no evidence. |

For several claims, the worst verdict wins: FALSE, then MISLEADING, then UNVERIFIED, then TRUE.

---

## Trusted Sources

Search is restricted to these domains:

- **Indian fact-checkers:** boomlive.in, altnews.in, factchecker.in, vishvasnews.com, thequint.com
- **Indian government:** pib.gov.in, mohfw.gov.in, india.gov.in, mygov.in
- **Indian news:** thehindu.com, ndtv.com, indianexpress.com, pti.in
- **Health and science:** who.int, nih.gov, cdc.gov, pubmed.ncbi.nlm.nih.gov, nature.com, science.org
- **International news:** bbc.com, reuters.com, apnews.com

There is no date restriction, so older hoaxes that resurface are still checked.

---

## Caching

- **Where:** MongoDB, with a 24-hour TTL index on each saved result.
- **Key:** SHA-256 of the input after trimming, collapsing whitespace and lowercasing, plus the language.
- **Images:** the key is based on the text read from the screenshot, so two screenshots of the same claim share a result (the OCR step still runs).
- **Other languages:** a hit in another language reuses the claims, verdicts and sources and only translates the short explanations (one Groq call).
- **Never cached:** results where a search or AI call failed, and all-UNVERIFIED results, so a temporary outage isn't served to everyone for a day.

### Measured latency (local, single runs, indicative)

| Input | Cache miss | Cache hit |
|---|---|---|
| Text | ~1.7 s | ~51 ms |
| Image | ~5.0 s | ~0.6 s (OCR still runs) |

These are single runs on a development machine, not a benchmark. Video is not listed because it needs end-to-end timing from job creation to completion.

---

## Security and Reliability

- Rate limit on submissions (not on job polling), helmet headers, configurable CORS, 100 KB JSON limit.
- Video links are matched by exact hostname, so look-alike domains are rejected.
- Uploads get random names, are never served publicly, and are always deleted after use.
- Input validation: text length, language whitelist, file type and size.
- LLM output is parsed defensively (fences, prose, cut-off JSON), and verdict labels are normalised.
- Claim and evidence text is passed as data with an instruction to ignore embedded commands.
- One failing claim, translation or claim pass never fails the whole request.
- 5xx errors return a generic message; details stay in server logs.

---

## Audio Playback

Text-to-speech uses the browser's built-in Web Speech API: free, with nothing stored on the server. It works on Android for all six languages, but on desktop the Bengali, Tamil, Telugu and Marathi voices are often not installed, so audio may be silent there. Server-side voices (for example Sarvam or Google Cloud TTS) would fix this; see the roadmap.

---

## Known Limitations

- **YouTube blocks cloud servers.** Captions often fetch fine from a home connection but fail from Render or other hosts. A hosted transcript API or residential proxy fixes this.
- **Videos without captions** can't be read on the YouTube path.
- **Instagram and Facebook** block scrapers; `yt-dlp` breaks periodically (`winget upgrade yt-dlp`) and needs `ffmpeg`.
- **Groq free-tier limits** (about 12k tokens per minute) can add waits of up to 20 seconds; requests are retried automatically.
- **Groq retires models** now and then. Models are set by `GROQ_TEXT_MODEL` and `GROQ_VISION_MODEL`.
- Only the first 3,000 characters of a video transcript are checked, and at most 5 claims per input.
- The same claim written in two different languages is two separate cache entries.
- Two identical new requests at the same moment both run the pipeline (no in-flight lock yet).

---

## Roadmap

- Server-side text-to-speech for all six languages (Sarvam or Google Cloud TTS), with a browser-voice fallback.
- Hosted transcript API for reliable YouTube, Instagram and Facebook videos.
- Lock or "in progress" marker to avoid duplicate processing of identical simultaneous requests.
- Benchmark script reporting median cache hit and miss latency per input type.
- "Paste the caption instead" fallback when a video can't be read.

---

## Deployment

### Backend → Render
1. Push the backend to GitHub.
2. Create a Web Service on render.com.
3. Add all `.env` variables, including `NODE_ENV=production` and `CORS_ORIGIN`.
4. Build command: `npm install`. Start command: `node src/index.js`.

### Frontend → Vercel
1. Push the frontend to GitHub.
2. Import it on vercel.com.
3. Add `VITE_API_URL=https://your-render-url.onrender.com/api`.
4. Deploy.

---

## Key Architectural Decisions

- **One pipeline for every input type.** Adapters turn input into text; `runCheck` then does caching, claim detection, verification and formatting for everyone.
- **English as the source of truth.** Claims, reasons and context are produced in English, then translated per user. That keeps verdicts consistent across languages and makes cross-language caching possible.
- **Evidence-only answers.** No search results means UNVERIFIED, and sources are taken from the search results by number.
- **Fail soft.** Partial failures degrade one claim or one explanation, never the whole check, and degraded results aren't cached.
- **Async video with Bull.** HTTP requests don't wait for slow downloads; the frontend polls.
- **Database cache with TTL.** MongoDB was already in the stack and gives expiry for free; Redis is reserved for the queue.
