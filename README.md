# QA Screenshot + AI | Assignment 2

A Chrome Manifest V3 extension for capturing QA screenshots and generating structured, validated AI feedback for geospatial map-data quality issues. Built as an extension of the QA Screenshot Extension (Assignment 1).

**Author:** Md Imran Khan  
**Project version:** 4.0.0  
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
| Handle failures | Visible error messages; bounded retries for transient failures | `server.js`, `popup.js` |
| Compare models | Three trials per model; validity, success, latency | `POST /compare` |
| Test the implementation | Node.js built-in test runner and mocked API tests | `server.test.js`, `popup.test.js` |
| Document and version the project | This README, `.gitignore`, Git history | Repository files |

## 2. Features

- Capture the active Chrome tab as a PNG with filename based on project, issue type, severity, case ID, and timestamp.
- Submit a short QA issue description for structured AI assessment.
- Choose between Gemini 3.5 Flash-Lite and Gemini 3.5 Flash.
- Validate the response fields: `issue_type`, `severity`, `summary`, `recommended_action`, `requires_human_review`.
- Reject unexpected fields locally. The Gemini request uses a compatible schema that omits unsupported `additionalProperties`.
- Compare both models over three trials each (six API calls), reporting success rate, valid JSON count, average latency, and errors.
- See clear backend connectivity, model, and validation errors in the popup.

## 3. Architecture and data flow

1. The user enters QA metadata and an issue description in `popup.html`.
2. `popup.js` sends a POST request to `http://127.0.0.1:8765/analyze` or `/compare`.
3. `server.js` reads the API key from the local `.env` and calls the Gemini API.
4. Gemini returns streaming text, which the server assembles and parses as JSON.
5. `schema.js` validates the JSON. The server sends newline-delimited JSON (NDJSON) status and result events.
6. The popup renders the validated result or a meaningful error.

The API key is held on the local server, **not** inside the Chrome extension. The backend listens only on `127.0.0.1`.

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

   Expect `status: ok`, `api_key_configured: True` and the two configured model IDs. This checks configuration, **not** whether Gemini will accept a live request.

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

## 7. Model comparison: observed run

The following are **actual results reported during a single six-trial run on 20 December 2026**, not a general benchmark.

| Metric | Gemini 3.5 Flash-Lite | Gemini 3.5 Flash |
|---|---:|---:|
| Trials | 3 | 3 |
| Successful / valid JSON | 3 / 3 | 1 / 3 |
| Observed success rate | 100% | 33.3% |
| Mean latency per trial | 1,376 ms | 14,019 ms |
| Reported errors | None | HTTP 503 high demand; HTTP 429 free-tier quota |

**Interpretation:** Flash-Lite was more reliable and faster **in this run**. The Flash failures reflect service demand and quota limits, not proof of lower response quality. The sample is too small to establish model accuracy. Average latency includes unsuccessful trials. Pricing is **not estimated**, because current per-model rates have not been verified.

**Reproduce:** Use the **Compare both models (3 trials each)** button. It makes six model calls and may incur charges or exhaust a free-tier quota. Do not repeatedly run comparisons while rate-limited.

## 8. Testing

Run:

```powershell
npm.cmd test
```

The included tests use **mock Gemini responses**, so they do not require an API key or incur API charges. They cover:

- Strict JSON validation and Gemini-compatible request schema.
- Health endpoint and successful analysis.
- HTTP 404 model error without unnecessary retry.
- Unsupported model and invalid input rejection.
- Three-trial comparison for both models.
- Model names in the popup.
- Analyze button request and display behavior.

A successful automated test run does not guarantee live Gemini availability. Verify a live analysis separately.

## 9. API endpoints

| Endpoint | Method | Purpose |
|---|---|---|
| `/health` | GET | Server status, API-key presence, configured models |
| `/analyze` | POST | NDJSON analysis events: status, retry, success/error |
| `/compare` | POST | Six-trial comparison returned as JSON |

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
| Gemini HTTP 404 | The selected model is not available to your account. Check available models before changing both backend and popup model IDs. |
| Gemini HTTP 429 | API quota/rate limit exceeded. Wait for quota reset or review plan limits. |
| Gemini HTTP 503 | Temporary provider high demand. Retry later. |
| Connection or response error | Confirm `/health`, keep server running, inspect backend terminal and extension DevTools Console. |
| No output | Check the popup status and server logs. Verify the final NDJSON event is `success`, not `error`. |

## 11. Security and responsible use

- `.env` is ignored by Git. **Do not commit API keys, tokens, internal map data, or customer information.**
- If an API key was shared in a file or chat, revoke it and use a newly generated key.
- Do not publish actual internal screenshots or proprietary road data in the public repository without authorization.
- The local server uses CORS and is intended for local development, **not** internet deployment or multi-user production use.
- Generated feedback must be checked by a qualified human against work instructions.

## 12. Repository structure

```text
.env.example       Example API key configuration (safe to publish)
.gitignore         Excludes secrets and generated files
manifest.json      Chrome extension configuration
popup.html         Extension interface and model selector
popup.js           Screenshot capture, API requests, result display
schema.js          Strict local JSON validation and Gemini schema
server.js          Local Gemini proxy, streaming, retries, comparison
popup.test.js      Popup tests
server.test.js     Backend and schema tests
package.json       Node.js scripts
README.md          Documentation
```

## 13. Limitations and future improvements

- Model availability, quota and pricing depend on the Gemini account and can change.
- Current model comparison is small and sensitive to quota limits.
- API cost estimation is intentionally disabled until current rates are verified.
- Future enhancements: model discovery, explicit rate-limit countdown, saved comparison reports, additional quality-evaluation criteria, and CI checks.

## 14. GitHub submission checklist

- [ ] Run `npm.cmd test` and save the passing test summary.
- [ ] Verify `.env` is **not** tracked (`git check-ignore .env`).
- [ ] Confirm no secrets or confidential evidence are in the repository.
- [ ] Add optional screenshots **only if they contain no sensitive data**.
- [ ] Commit the code and README.
- [ ] Push to the intended GitHub repository.
- [ ] Confirm GitHub shows `README.md`, source files, and tests.
- [ ] Submit the GitHub repository link and any course-specific deliverables.

*Note: The exact course assignment rubric was not included with this project. This README documents the implemented features and observed results; reconcile it with your course's official submission checklist before final submission.*
