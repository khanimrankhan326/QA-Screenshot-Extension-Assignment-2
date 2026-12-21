import fs from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {MODELS, createAnalyzer} from './gemini.js';
import {loadEnv} from './env.js';

export function loadTasks() {
  return JSON.parse(fs.readFileSync(new URL('./tasks.json', import.meta.url), 'utf8'));
}

/** Run every baseline task on every model, one after another, and summarise per model. */
export async function runBenchmark({analyze, tasks = loadTasks(), models = MODELS, onProgress = () => {}, signal}) {
  const results = [];
  for (const model of models) {
    const runs = [];
    for (const task of tasks) {
      if (signal?.aborted) throw Error('Benchmark cancelled');
      onProgress({model, task: task.id, done: runs.length, total: tasks.length});
      runs.push(await analyze(task, model, {signal}));
    }
    const costs = runs.map(r => r.estimated_cost_usd).filter(c => c != null);
    const total = runs.length;
    results.push({
      model, tasks: total,
      success: runs.filter(r => r.ok).length,
      valid_first_try: runs.filter(r => r.valid_first_try).length,
      retried: runs.filter(r => r.attempts > 1).length,
      average_latency_ms: Math.round(runs.reduce((sum, r) => sum + r.latency_ms, 0) / total),
      total_cost_usd: costs.length ? costs.reduce((a, b) => a + b, 0) : null,
      average_cost_usd: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : null,
      errors: runs.filter(r => !r.ok).map(r => r.error)
    });
  }
  return {generated_at: new Date().toISOString(), task_count: tasks.length, results};
}

const pct = (n, d) => `${n}/${d} (${Math.round(100 * n / d)}%)`;
const usd = v => (v == null ? 'n/a' : `$${v.toFixed(5)}`);

export function toMarkdown(report) {
  const rows = report.results.map(r =>
    `| ${r.model} | ${pct(r.success, r.tasks)} | ${pct(r.valid_first_try, r.tasks)} | ${r.average_latency_ms.toLocaleString('en-US')} ms | ${usd(r.average_cost_usd)} | ${usd(r.total_cost_usd)} |`);
  return [
    `Run on ${report.generated_at.slice(0, 10)}, ${report.task_count} baseline tasks per model (see tasks.json).`, '',
    '| Model | Success | Valid JSON on first try | Avg latency | Avg cost / task | Total cost |',
    '|---|---:|---:|---:|---:|---:|', ...rows
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnv();
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'YOUR_API_KEY_HERE') {
    console.error('Set GEMINI_API_KEY in .env first.'); process.exit(1);
  }
  const {analyze} = createAnalyzer({logger: {log() {}, error: console.error}});
  const report = await runBenchmark({analyze, onProgress: p => console.log(`${p.model}: task ${p.done + 1}/${p.total} (${p.task})`)});
  const dir = fileURLToPath(new URL('.', import.meta.url));
  fs.writeFileSync(`${dir}results.json`, JSON.stringify(report, null, 2) + '\n');
  fs.writeFileSync(`${dir}RESULTS.md`, `# Model comparison results\n\n${toMarkdown(report)}\n\n**Success** = final reply passed schema validation (after at most one retry). **Valid JSON on first try** = the first reply already passed. Latency is wall-clock per task including any retry. Cost is estimated from reported token usage at the list prices in \`pricing.js\`.\n`);
  console.log(`\n${toMarkdown(report)}\n\nWrote RESULTS.md and results.json`);
}
