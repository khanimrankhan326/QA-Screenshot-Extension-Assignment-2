import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer, MODELS} from './server.js';
import {validate, geminiSchema} from './schema.js';
import {estimateCostUsd} from './pricing.js';

const valid = {project: 'RoadMedian', issue_type: 'Geometry Error', severity: 'Medium', case_id: 'CASE-123', description: 'Barrier extends into buffer area', model: 'gemini-3.5-flash-lite'};
const answer = {issue_type: 'Geometry Error', severity: 'Medium', summary: 'Barrier outside scope', recommended_action: 'Review geometry and task boundary', requires_human_review: true};
const usageMetadata = {promptTokenCount: 100, candidatesTokenCount: 50, thoughtsTokenCount: 10};

async function withServer(mock, run) {
  const server = createServer({apiKey: 'TEST_KEY_ONLY', fetchImpl: mock, logger: {log() {}, error() {}}, backoffMs: 1});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise(resolve => server.close(resolve)); }
}
const sse = text => `data: ${JSON.stringify({candidates: [{content: {parts: [{text}]}}], usageMetadata})}\n\n`;
/** A Gemini SSE response delivered in several pieces, like the real streaming API. */
function mockStream(text, pieces = 3) {
  const size = Math.ceil(text.length / pieces);
  const parts = Array.from({length: pieces}, (_, i) => text.slice(i * size, (i + 1) * size)).filter(Boolean);
  const body = new ReadableStream({start(controller) {
    const enc = new TextEncoder();
    parts.forEach((p, i) => controller.enqueue(enc.encode(`data: ${JSON.stringify({candidates: [{content: {parts: [{text: p}]}}], ...(i === parts.length - 1 ? {usageMetadata} : {})})}\n\n`)));
    controller.close();
  }});
  return new Response(body, {status: 200, headers: {'Content-Type': 'text/event-stream'}});
}
const mockSse = obj => new Response(sse(JSON.stringify(obj)), {status: 200, headers: {'Content-Type': 'text/event-stream'}});
const post = (base, path, body, headers = {}) => fetch(base + path, {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)});
const ndjson = async response => (await response.text()).trim().split('\n').map(line => JSON.parse(line));

test('strict local validation and Gemini-compatible schema', () => {
  assert.equal(validate(answer), null);
  assert.match(validate({...answer, unexpected: 'x'}), /Unexpected field/);
  assert.match(validate({...answer, severity: 'Huge'}), /Invalid value/);
  assert.match(validate({...answer, requires_human_review: 'yes'}), /Invalid type/);
  assert.match(validate({...answer, summary: '  '}), /Empty/);
  assert.equal('additionalProperties' in geminiSchema, false);
});

test('cost is computed from list prices and thinking tokens count as output', () => {
  assert.equal(estimateCostUsd('gemini-3.5-flash', 1e6, 1e6), 10.5);
  assert.equal(estimateCostUsd('gemini-3.5-flash-lite', 1e6, 0), 0.3);
  assert.equal(estimateCostUsd('unknown-model', 1, 1), null);
});

test('health, successful analysis, token usage and cost', async () => {
  let called = 0;
  await withServer(async (url, opts) => {
    called++;
    assert.match(url, /gemini-3\.5-flash-lite:streamGenerateContent\?alt=sse/);
    const payload = JSON.parse(opts.body);
    assert.equal('additionalProperties' in payload.generationConfig.responseSchema, false);
    return mockSse(answer);
  }, async base => {
    const health = await (await fetch(base + '/health')).json();
    assert.equal(health.api_key_configured, true);
    assert.deepEqual(health.models, MODELS);
    const response = await post(base, '/analyze', valid);
    assert.equal(response.status, 200);
    const last = (await ndjson(response)).at(-1);
    assert.equal(last.type, 'success');
    assert.equal(last.data.summary, answer.summary);
    assert.equal(last.attempts, 1);
    assert.equal(last.valid_first_try, true);
    assert.deepEqual(last.usage_tokens, {input: 100, output: 60});
    assert.ok(Math.abs(last.estimated_cost_usd - (100 * 0.30 + 60 * 2.50) / 1e6) < 1e-12);
  });
  assert.equal(called, 1);
});

test('reply is streamed to the client as chunk events before the final result', async () => {
  await withServer(async () => mockStream(JSON.stringify(answer), 4), async base => {
    const events = await ndjson(await post(base, '/analyze', valid));
    const chunks = events.filter(e => e.type === 'chunk');
    assert.ok(chunks.length >= 3, 'expected several chunk events');
    assert.equal(chunks.map(c => c.text).join(''), JSON.stringify(answer));
    assert.equal(events.at(-1).type, 'success');
    assert.ok(events.indexOf(chunks[0]) < events.length - 1);
  });
});

test('invalid reply is retried exactly once and the retry includes the validation error', async () => {
  const bodies = [];
  await withServer(async (url, opts) => {
    bodies.push(JSON.parse(opts.body));
    return bodies.length === 1 ? mockSse({...answer, severity: 'Huge'}) : mockSse(answer);
  }, async base => {
    const events = await ndjson(await post(base, '/analyze', valid));
    const retry = events.find(e => e.type === 'retry');
    assert.equal(retry.reason, 'validation');
    assert.match(retry.message, /Invalid value for severity/);
    const last = events.at(-1);
    assert.equal(last.type, 'success');
    assert.equal(last.attempts, 2);
    assert.equal(last.valid_first_try, false);
    assert.deepEqual(last.usage_tokens, {input: 200, output: 120}); // both calls are counted
  });
  assert.equal(bodies.length, 2);
  const retryContents = bodies[1].contents;
  assert.equal(retryContents.length, 3);
  assert.equal(retryContents[1].role, 'model');
  assert.match(retryContents[2].parts[0].text, /Invalid value for severity/);
});

test('non-JSON reply that stays invalid fails after one retry, not more', async () => {
  let called = 0;
  await withServer(async () => { called++; return new Response(sse('this is not json'), {status: 200}); }, async base => {
    const last = (await ndjson(await post(base, '/analyze', valid))).at(-1);
    assert.equal(last.type, 'error');
    assert.match(last.message, /Validation failed after retry/);
    assert.equal(last.attempts, 2);
  });
  assert.equal(called, 2);
});

test('404 is not retried and the error is shown in the stream', async () => {
  let called = 0;
  await withServer(async () => { called++; return new Response(JSON.stringify({error: {message: 'Model unavailable'}}), {status: 404}); }, async base => {
    const last = (await ndjson(await post(base, '/analyze', valid))).at(-1);
    assert.equal(last.type, 'error');
    assert.match(last.message, /404/);
  });
  assert.equal(called, 1);
});

test('temporary 503 is retried and then succeeds', async () => {
  let called = 0;
  await withServer(async () => { called++; return called === 1 ? new Response('{"error":{"message":"high demand"}}', {status: 503}) : mockSse(answer); }, async base => {
    const events = await ndjson(await post(base, '/analyze', valid));
    assert.equal(events.find(e => e.type === 'retry').reason, 'transport');
    assert.equal(events.at(-1).type, 'success');
  });
  assert.equal(called, 2);
});

test('reject unsupported models, missing description and foreign web origins', async () => {
  await withServer(async () => { throw Error('Must not call Gemini'); }, async base => {
    for (const payload of [{...valid, model: 'gemini-2.5-flash'}, {...valid, description: ''}]) {
      assert.equal((await post(base, '/analyze', payload)).status, 400);
    }
    assert.equal((await post(base, '/analyze', valid, {Origin: 'https://evil.example'})).status, 403);
  });
});

test('compare runs every baseline task on both models and reports cost', async () => {
  let count = 0;
  await withServer(async () => { count++; return mockSse(answer); }, async base => {
    const tasks = (await (await fetch(base + '/health')).json()).baseline_tasks;
    const data = await (await post(base, '/compare', {})).json();
    assert.equal(data.results.length, 2);
    assert.deepEqual(data.results.map(r => r.success), [tasks, tasks]);
    assert.deepEqual(data.results.map(r => r.valid_first_try), [tasks, tasks]);
    assert.ok(data.results[0].average_cost_usd > 0);
    assert.ok(data.results[0].average_cost_usd < data.results[1].average_cost_usd); // Flash-Lite is cheaper
    assert.equal(count, tasks * 2);
  });
});
