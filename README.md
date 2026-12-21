# QA Screenshot + AI | Assignment 2

A Chrome Manifest V3 extension for capturing QA screenshots and generating structured, validated AI feedback for geospatial map-data quality issues. Built as an extension of the QA Screenshot Extension (Assignment 1).

**Author:** Md Imran Khan  
**Project version:** 2.0.0  
**Runtime:** Node.js 20+ and Chrome  
**Models configured:** `gemini-3.5-flash-lite` and `gemini-3.5-flash`

> **Privacy:** Use only approved, non-confidential issue descriptions. AI requests leave your machine for the Google Gemini API. Screenshots are downloaded locally and are not sent to Gemini by this application.

## 1. Assignment objectives and implemented features

| Requirement / objective | Implementation | Evidence |
|---|---|---|
| Build on Assignment 1 | Chrome extension retains QA metadata and screenshot capture | `popup.html`, `popup.js`, `manifest.json` |
| Integrate an LLM | Local Node.js proxy calls Google Gemini | `server.js` |
| Support two models | Flash-Lite and Flash selectable in popup | `popup.html`, `server.js` |
| Return machine-readable output | Gemini JSON response schema and local validation | `schema.js` |
| Streaming | Gemini's streamed reply is forwarded chunk by chunk and shown in the popup as it arrives | `gemini.js`, `server.js`, `popup.js` |
| Validate every reply, retry once with the error | Each reply is parsed and checked against the schema. On failure the model is asked once more and the request includes the validation error | `gemini.js`, `schema.js` |
| Handle failures | Visible error messages; bounded retries for temporary network / 429 / 5xx problems | `gemini.js`, `popup.js` |
| Compare models | Baseline task set run on both models; success, valid-JSON rate, latency, cost | `POST /compare`, `npm run benchmark`, `RESULTS.md` |
| Test the implementation | Node.js built-in test runner and mocked API tests | `server.test.js`, `popup.test.js` |
| Document and version the project | This README, `.gitignore`, Git history | Repository files |

## 2. Features

- Capture the active Chrome tab as a PNG with filename based on project, issue type, severity, case ID, and timestamp.
- Submit a short QA issue description for structured AI assessment.
- Choose between Gemini 3.5 Flash-Lite and Gemini 3.5 Flash.
- Validate the response fields: `issue_type`, `severity`, `summary`, `recommended_action`, `requires_human_review`.
- Reject unexpected fields locally. The Gemini request uses a compatible schema that omits unsupported `additionalProperties`.
- Watch the reply stream into the popup while it is being generated.
- If a reply is not valid JSON or does not match the schema, the model is retried **once** with the validation error message included in the request.
- Compare both models on the baseline task set in `tasks.json`, reporting success, valid-JSON rate, average latency and estimated cost.
- See clear backend connectivity, model, and validation errors in the popup.

## 3. Architecture and data flow

1. The user enters QA metadata and an issue description in `popup.html`.
2. `popup.js` sends a POST request to `http://127.0.0.1:8765/analyze` or `/compare`.
3. `server.js` reads the API key from the local `.env` and calls the Gemini API.
4. Gemini streams its reply (server-sent events). The server forwards each piece to the popup as an NDJSON `chunk` event, so text appears while it arrives.
5. When the stream ends, `gemini.js` parses the JSON and `schema.js` validates it. If that fails, the server sends a `retry` event and asks Gemini once more, adding the model's bad reply and the validation error to the conversation.
6. The popup shows the validated JSON, latency, token counts and estimated cost, or a meaningful error.

Temporary problems (network error, timeout, HTTP 429 or 5xx) are retried up to two more times with a short delay. That is separate from the one validation retry. Closing the popup cancels the in-flight request.

The API key is held on the local server, **not** inside the Chrome extension. The backend listens only on `127.0.0.1` and rejects requests from ordinary web pages (only `chrome-extension://` origins are accepted).

## 4. Prerequisites

- Windows with PowerShell and Google Chrome.
- Node.js 20+ and npm (`node -v`, `npm.cmd -v`).
- Git (`git --version`).
- A Gemini API key with access to the configured models.

No external npm dependencies are required for this version.

## 5. Installation and running

1. Download/extract the project into a **new folder**. Avoid mixing files with earlier Assignment 2 builds.
2. Open the extracted folder in VS Code.
3. Copy `.env.example` to `.env` and replace `YOUR_API_KEY_HERE` with a **private** Gemini API key. Never publish `.env`.
4. Run tests:

   ```powershell
   npm.cmd test
   ```

5. Start the backend:

   ```powershell
   npm.cmd start
   ```

   Expected: `QA AI server listening on http://127.0.0.1:8765`

6. In a second PowerShell terminal, check:

   ```powershell
   Invoke-RestMethod http://127.0.0.1:8765/health
   ```

   Expect `status: ok`, `api_key_configured: True`, the two configured model IDs and the number of baseline tasks. This checks configuration, **not** whether Gemini will accept a live request.

7. In Chrome open `chrome://extensions`, enable **Developer mode**, disable/remove the old Assignment 2 copy, and choose **Load unpacked**. Select this new folder (the one containing `manifest.json`).
8. Open the extension, enter a non-confidential QA description, select a model, and click **Analyze with AI**.
9. Keep the backend terminal running while using the extension.

## 6. Example QA use case

**Project:** RoadMedian  
**Issue type:** Geometry Error  
**Severity:** Medium  
**Case ID:** CASE-123  
**Description:** Barrier geometry extends beyond the defined task scope into the buffer area. Verify the task boundary and applicable work instructions.

The AI should return an object shaped like this (illustrative, **not** a guaranteed response):

```json
{
  "issue_type": "Geometry Error",
  "severity": "Medium",
  "summary": "Barrier geometry extends beyond the defined task scope.",
  "recommended_action": "Verify the geometry against the task boundary and applicable work instructions.",
  "requires_human_review": true
}
```

Human reviewers remain responsible for decisions about map edits and work-instruction compliance.

## 7. Model comparison results

The full table lives in [`RESULTS.md`](RESULTS.md). Generate it with your own key:

```powershell
npm.cmd run benchmark
```

This runs every task in `tasks.json` (the baseline task set) on both models, one after another, and writes `RESULTS.md` and `results.json`. The popup button **Compare both models** runs the same set and shows the table in the popup. Replace the tasks in `tasks.json` with your Session 1 baseline tasks if they differ.

| Column | Meaning |
|---|---|
| Success | Final reply passed schema validation (after at most one retry) |
| Valid JSON on first try | The first reply already passed validation, with no retry |
| Avg latency | Wall-clock time per task, including any retry and failed tasks |
| Avg cost / task | Estimated from the token counts Gemini reports, at the list prices in `pricing.js` (thinking tokens are billed as output) |

Prices come from <https://ai.google.dev/pricing> (standard paid tier, checked December 2026): Flash-Lite $0.30 in / $2.50 out and Flash $1.50 in / $9.00 out per 1M tokens. Re-check them before relying on cost numbers. On the free tier you are not charged, but the estimate still shows what the paid tier would cost.

**Earlier run, kept for reference** (one description x 3 trials, 20 December 2026, before cost tracking was added): Flash-Lite succeeded 3/3 with mean latency 1,376 ms; Flash succeeded 1/3 with mean latency 14,019 ms because of HTTP 503 (high demand) and HTTP 429 (free-tier quota). The sample is small and says nothing about answer quality.

Do not run the comparison repeatedly while rate-limited.

## 8. Testing

Run:

```powershell
npm.cmd test
```

The included tests use **mock Gemini responses**, so they do not require an API key or incur API charges. They cover:

- Strict JSON validation and Gemini-compatible request schema.
- Cost calculation.
- Health endpoint and successful analysis with token usage and cost.
- The reply being streamed as several `chunk` events.
- Exactly one validation retry, and that the retry request contains the validation error.
- Temporary 503 retried; HTTP 404 not retried.
- Unsupported model, invalid input and foreign-origin rejection.
- Baseline-task comparison across both models.
- Model names in the popup, and the Analyze button showing a streamed result.

A successful automated test run does not guarantee live Gemini availability. Verify a live analysis separately.

## 9. API endpoints

| Endpoint | Method | Purpose |
|---|---|---|
| `/health` | GET | Server status, API-key presence, configured models |
| `/analyze` | POST | NDJSON events: `status`, `chunk` (streamed text), `retry`, then `success` or `error` |
| `/compare` | POST | Runs the baseline task set on both models, returns the results as JSON |

Example PowerShell analysis request (with the server running):

```powershell
$body = @{
  project = 'RoadMedian'
  issue_type = 'Geometry Error'
  severity = 'Medium'
  case_id = 'CASE-123'
  description = 'Barrier geometry extends beyond the task scope.'
  model = 'gemini-3.5-flash-lite'
} | ConvertTo-Json

$response = Invoke-WebRequest -Uri 'http://127.0.0.1:8765/analyze' -Method POST -ContentType 'application/json' -Body $body -UseBasicParsing
[System.Text.Encoding]::UTF8.GetString($response.Content)
```

**Important:** An HTTP 200 response may contain an NDJSON `type:error` event; check the last event for `type:success` and validated data.

## 10. Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `npm.cmd` not recognized | fnm/Node.js not initialized in the current PowerShell session. Check `fnm --version`, `node -v`, and your PowerShell profile. |
| `EADDRINUSE` port 8765 | Another backend is running. Stop the old server rather than launching a second copy. |
| Old Gemini 2.5 shown | Chrome loaded an older extension directory. Remove the old copy, then Load unpacked from this folder. |
| `additionalProperties` HTTP 400 | Older schema was sent directly. This version strips that unsupported property from the Gemini request. |
| `Forbidden origin` (HTTP 403) | The request came from a normal web page. Only the extension may call the local server. |
| Gemini HTTP 404 | The selected model is not available to your account. Check available models before changing both backend and popup model IDs. |
| Gemini HTTP 429 | API quota/rate limit exceeded. Wait for quota reset or review plan limits. |
| Gemini HTTP 503 | Temporary provider high demand. Retry later. |
| Connection or response error | Confirm `/health`, keep server running, inspect backend terminal and extension DevTools Console. |
| No output | Check the popup status and server logs. Verify the final NDJSON event is `success`, not `error`. |

## 11. Security and responsible use

- `.env` is ignored by Git. **Do not commit API keys, tokens, internal map data, or customer information.**
- If an API key was shared in a file or chat, revoke it and use a newly generated key.
- Do not publish actual internal screenshots or proprietary road data in the public repository without authorization.
- The local server only accepts requests from the extension and is intended for local development, **not** internet deployment or multi-user production use.
- Generated feedback must be checked by a qualified human against work instructions.

## 12. Repository structure

```text
.env.example       Example API key configuration (safe to publish)
.gitignore         Excludes secrets and generated files
manifest.json      Chrome extension configuration
popup.html         Extension interface and model selector
popup.js           Screenshot capture, streaming display, comparison table
schema.js          Strict local JSON validation and Gemini schema
gemini.js          Gemini streaming client, validation, retry with error message, cost
pricing.js         Per-model list prices and cost estimate
env.js             Loads .env
server.js          Local HTTP server (/health, /analyze, /compare)
benchmark.js       Baseline task runner; writes RESULTS.md and results.json
tasks.json         Baseline task set
RESULTS.md         Results table (regenerate with npm run benchmark)
popup.test.js      Popup tests
server.test.js     Backend, streaming, validation and retry tests
package.json       Node.js scripts
README.md          Documentation
```

## 13. Limitations and future improvements

- Model availability, quota and pricing depend on the Gemini account and can change.
- The model comparison uses a small task set and is sensitive to quota limits.
- Cost is an estimate from list prices that can change; it ignores free-tier credits and discounts.
- Future enhancements: model discovery, explicit rate-limit countdown, saved comparison reports, additional quality-evaluation criteria, and CI checks.

## 14. GitHub submission checklist

- [ ] Run `npm.cmd test` and save the passing test summary.
- [ ] Run `npm.cmd run benchmark` and commit the generated `RESULTS.md` and `results.json`.
- [ ] Record the YouTube demo and share the link on the LMS (and optionally add it to this README).
- [ ] Verify `.env` is **not** tracked (`git check-ignore .env`).
- [ ] Confirm no secrets or confidential evidence are in the repository.
- [ ] Add optional screenshots **only if they contain no sensitive data**.
- [ ] Commit the code and README.
- [ ] Push to the intended GitHub repository.
- [ ] Confirm GitHub shows `README.md`, source files, and tests.
- [ ] Submit the GitHub repository link and any course-specific deliverables.

*Note: The exact course assignment rubric was not included with this project. This README documents the implemented features and observed results; reconcile it with your course's official submission checklist before final submission.*
