# Model comparison results

Run on 2026-12-21, 5 baseline tasks per model (see tasks.json).

| Model | Success | Valid JSON on first try | Avg latency | Avg cost / task | Total cost |
|---|---:|---:|---:|---:|---:|
| gemini-3.5-flash-lite | 5/5 (100%) | 5/5 (100%) | 1,082 ms | $0.00022 | $0.00111 |
| gemini-3.5-flash | 2/5 (40%) | 2/5 (40%) | 87,791 ms | $0.00400 | $0.00800 |

**Success** = final reply passed schema validation (after at most one retry). **Valid JSON on first try** = the first reply already passed. Latency is wall-clock per task including any retry. Cost is estimated from reported token usage at the list prices in `pricing.js`.
