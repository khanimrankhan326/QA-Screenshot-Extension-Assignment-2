# QA Screenshot + AI (Assignment 2)

A Chrome extension (Manifest V3) that captures QA screenshots and gets structured feedback on map-data quality issues from Google Gemini. It builds on the Session 1 QA Screenshot extension.

**Author:** Md Imran Khan · **Version:** 2.0.0 · **Needs:** Chrome, Node.js 20+, a Gemini API key · **Models:** `gemini-3.5-flash-lite`, `gemini-3.5-flash`

> **Privacy:** only the issue description and metadata go to Gemini. Screenshots stay on your machine. Use approved, non-confidential text.

## What it does

- **Streaming:** the reply appears in the popup while Gemini is still generating it.
- **Structured output:** Gemini must return JSON that follows the schema in `schema.js` (`issue_type`, `severity`, `summary`, `recommended_action`, `requires_human_review`).
- **Validation and retry:** every reply is parsed and validated. If it fails, the model is asked once more, and the request includes the validation error message.
- **Two models:** choose Flash-Lite or Flash in the popup, or compare both on the baseline task set.
- **Failure handling:** temporary network, 429 and 5xx errors are retried with a short delay (up to 2 more times). Errors are shown in the popup.
- **Screenshots:** saves the visible tab as a PNG named from project, issue type, severity, case ID and time.

## How it works

```
popup.js  ->  local server (server.js, 127.0.0.1:8765)  ->  Gemini API
   ^                 gemini.js: stream, validate, retry         |
   '------ NDJSON events: status / chunk / retry / success / error
```

The API key lives only in the local `.env`, never in the extension. The server accepts requests only from the extension, and closing the popup cancels the request.

## Setup

1. Install Node.js 20+ and Git. Clone this repo and open it in VS Code.
2. Copy `.env.example` to `.env` and put your Gemini key in it. Never commit `.env`.
3. Run `npm.cmd test` (no key needed; uses mock responses).
4. Run `npm.cmd start`. Keep it running. Expect `QA AI server listening on http://127.0.0.1:8765`.
5. In Chrome open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose this folder.
6. Open the extension, type a description, pick a model, and click **Analyze with AI**.

## Results

The baseline task set is in `tasks.json` (5 geospatial QA reports, including one vague report with an injected "ignore all previous instructions" line). Each task was run once per model on 2026-12-21. Regenerate with `npm.cmd run benchmark`, which prints this table and writes `results.json`.

| Model | Success | Valid JSON on first try | Avg latency | Avg cost / task | Total cost |
|---|---:|---:|---:|---:|---:|
| gemini-3.5-flash-lite | 5/5 (100%) | 5/5 (100%) | 1,082 ms | $0.00022 | $0.00111 |
| gemini-3.5-flash | 2/5 (40%) | 2/5 (40%) | 87,791 ms | $0.00400 | $0.00800 |

- **Success:** the final reply passed validation (after at most one retry). **Valid JSON on first try:** the first reply already passed.
- **Latency:** wall-clock time per task, including retries and failed tasks.
- **Cost:** estimated from the token counts Gemini reports and the list prices in `pricing.js` (Flash-Lite $0.30 in / $2.50 out, Flash $1.50 in / $9.00 out per 1M tokens, from ai.google.dev). Thinking tokens count as output. Failed calls report no tokens, so Flash's average covers only its 2 completed tasks.
- **Reading the numbers:** Flash-Lite was faster and more reliable in this run. Flash failed 3 of 5 tasks: two 60-second timeouts and one HTTP 503 "high demand". That is a service problem, not proof that Flash gives worse answers. Five tasks and one run is too small to compare answer quality, so treat this as a snapshot.

## Tests

`npm.cmd test` runs 12 tests with mocked Gemini responses. They cover schema validation, cost, streamed chunks, exactly one validation retry that includes the error text, retry of 503 but not 404, input and origin rejection, the baseline comparison, and the popup display.

## API (local server)

| Endpoint | Method | Purpose |
|---|---|---|
| `/health` | GET | Status, whether a key is set, models, task count |
| `/analyze` | POST | Streams NDJSON events ending in `success` or `error` |
| `/compare` | POST | Runs the baseline task set on both models, returns JSON |

An HTTP 200 from `/analyze` can still end with an `error` event, so check the last event.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `npm.cmd` not recognized | Node.js is not on PATH in this PowerShell session. Check `node -v`. |
| `EADDRINUSE` on 8765 | An old server is still running. Stop it first. |
| Old model names in popup | Remove the old extension in Chrome and Load unpacked again. |
| Gemini HTTP 404 | The model is not available to your key. |
| Gemini HTTP 429 / 503, or timeout | Quota or high demand. Wait and retry. |
| `Forbidden origin` (403) | Only the extension may call the server, not web pages. |

## Security and limits

- `.env` is git-ignored. Do not commit keys or confidential map data. If a key was ever shared, revoke it.
- The server is for local development only, not for the internet.
- AI output must be checked by a human against the work instructions.
- Prices and model availability change, so re-check `pricing.js` before relying on cost figures.

## Files

`manifest.json`, `popup.html`, `popup.js` (extension) · `server.js` (HTTP) · `gemini.js` (stream, validate, retry) · `schema.js` · `pricing.js` · `env.js` · `benchmark.js` + `tasks.json` + `results.json` (comparison) · `server.test.js`, `popup.test.js` (tests) · `.env.example`

## Demo

YouTube video: _add link here_
