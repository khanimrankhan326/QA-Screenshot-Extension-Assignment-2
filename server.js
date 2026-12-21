import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {MODELS, createAnalyzer} from './gemini.js';
import {runBenchmark, loadTasks} from './benchmark.js';
import {loadEnv} from './env.js';

export {MODELS};

const keyConfigured = key => Boolean(key && key !== 'YOUR_API_KEY_HERE');
const readableError = err => (err instanceof Error ? err.message : String(err));

function inputValid(fields) {
  return fields && typeof fields === 'object' && typeof fields.description === 'string' &&
    fields.description.trim().length > 0 && fields.description.length <= 4000 &&
    ['project', 'issue_type', 'severity', 'case_id'].every(k => typeof fields[k] === 'string' && fields[k].length <= 150);
}
async function readBody(req) {
  req.setEncoding('utf8'); // avoids corrupting multi-byte characters split across chunks
  let text = '';
  for await (const part of req) { text += part; if (text.length > 12000) throw Error('Request too large'); }
  return JSON.parse(text);
}
function corsHeaders(req, type = 'application/json') {
  const headers = {'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin'};
  // Only the extension's own origin may read responses; ordinary web pages get no CORS access.
  if (req.headers.origin?.startsWith('chrome-extension://')) headers['Access-Control-Allow-Origin'] = req.headers.origin;
  return headers;
}
function sendJson(req, res, status, data) { res.writeHead(status, corsHeaders(req)); res.end(JSON.stringify(data)); }
function sendEvent(res, data) { if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(data) + '\n'); }

export function createServer({apiKey = process.env.GEMINI_API_KEY, fetchImpl = globalThis.fetch, logger = console, backoffMs} = {}) {
  const {analyze} = createAnalyzer({apiKey, fetchImpl, logger, ...(backoffMs === undefined ? {} : {backoffMs})});

  return http.createServer(async (req, res) => {
    const pathname = (req.url || '').split('?')[0];
    logger.log(`${new Date().toISOString()} ${req.method} ${pathname}`);
    // Stop paying for work nobody is waiting for (the popup closes when it loses focus).
    const cancel = new AbortController();
    res.on('close', () => { if (!res.writableEnded) cancel.abort(); });

    const origin = req.headers.origin;
    if (origin && !origin.startsWith('chrome-extension://')) return sendJson(req, res, 403, {error: 'Forbidden origin'});
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {...corsHeaders(req), 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type'});
      return res.end();
    }
    if (req.method === 'GET' && pathname === '/health') {
      return sendJson(req, res, 200, {status: 'ok', api_key_configured: keyConfigured(apiKey), models: MODELS, baseline_tasks: loadTasks().length});
    }
    if (req.method !== 'POST' || !['/analyze', '/compare'].includes(pathname)) return sendJson(req, res, 404, {error: 'Not found'});
    if (!keyConfigured(apiKey)) return sendJson(req, res, 503, {error: 'Set GEMINI_API_KEY in your local .env file'});

    let fields;
    try { fields = await readBody(req); } catch (err) { return sendJson(req, res, 400, {error: readableError(err)}); }

    if (pathname === '/analyze') {
      if (!inputValid(fields)) return sendJson(req, res, 400, {error: 'Provide valid metadata and an issue description (max 4000 characters)'});
      if (!MODELS.includes(fields.model)) return sendJson(req, res, 400, {error: 'Unsupported model. Reload the extension and select a current model.'});
      res.writeHead(200, corsHeaders(req, 'application/x-ndjson; charset=utf-8'));
      sendEvent(res, {type: 'status', message: `Analyzing with ${fields.model}...`});
      const result = await analyze(fields, fields.model, {onEvent: event => sendEvent(res, event), signal: cancel.signal});
      logger.log(`Analyze finished: model=${fields.model} ok=${result.ok} attempts=${result.attempts}`);
      const {ok, error, ...rest} = result;
      sendEvent(res, ok ? {type: 'success', ...rest} : {type: 'error', message: error, ...rest});
      return res.end();
    }

    // /compare: run the baseline task set (tasks.json) on every model.
    try {
      const report = await runBenchmark({analyze, signal: cancel.signal});
      return sendJson(req, res, 200, report);
    } catch (err) {
      if (!res.writableEnded) return sendJson(req, res, 500, {error: readableError(err)});
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnv();
  const port = Number(process.env.PORT) || 8765;
  const server = createServer();
  server.on('error', err => { console.error(`Server startup failed: ${err.message}`); process.exitCode = 1; });
  server.listen(port, '127.0.0.1', () => console.log(`QA AI server listening on http://127.0.0.1:${port}`));
}
