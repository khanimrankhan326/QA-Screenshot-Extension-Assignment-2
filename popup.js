const $ = id => document.getElementById(id);
const BASE = 'http://127.0.0.1:8765';
const fieldData = () => ({
  project: $('project').value.trim() || 'Project',
  issue_type: $('issue').value.trim() || 'Issue',
  severity: $('severity').value,
  case_id: $('caseid').value.trim() || 'CaseID',
  description: $('description').value.trim()
});
const safeName = text => text.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 65) || 'NA';
const errorMessage = err => (err instanceof Error ? err.message : String(err));
const formatUsd = value => (value == null ? 'n/a' : `$${value.toFixed(5)}`);
function setBusy(state) { $('analyze').disabled = state; $('compare').disabled = state; }
function resetMessages() { $('error').textContent = ''; $('metrics').replaceChildren(); }

let streamedText = '';
function handleEvent(event) {
  if (event.type === 'status') {
    $('status').textContent = event.message;
  } else if (event.type === 'chunk') {
    streamedText += event.text;               // show the reply while it arrives
    $('result').textContent = streamedText;
    $('status').textContent = 'Receiving reply...';
  } else if (event.type === 'retry') {
    streamedText = '';
    $('result').textContent = 'Retrying...';
    $('status').textContent = event.reason === 'validation'
      ? `Reply failed validation, retrying once with the error message: ${event.message}`
      : `Temporary problem, retrying (attempt ${event.attempt}): ${event.message}`;
  } else if (event.type === 'success') {
    $('result').textContent = JSON.stringify(event.data, null, 2);
    $('status').textContent = `Analysis complete. Valid JSON on attempt ${event.attempts}.`;
    const tokens = event.usage_tokens ? ` | Tokens in/out: ${event.usage_tokens.input}/${event.usage_tokens.output}` : '';
    $('metrics').textContent = `Latency: ${event.latency_ms} ms | Cost: ${formatUsd(event.estimated_cost_usd)}${tokens}`;
  } else if (event.type === 'error') {
    $('error').textContent = event.message || 'Analysis failed';
    $('status').textContent = 'Gemini analysis failed';
    $('result').textContent = 'No validated feedback returned.';
  }
}

async function streamRequest(path, payload, onEvent) {
  const response = await fetch(BASE + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try { message = JSON.parse(text).error || text; } catch { /* keep raw text */ }
    throw Error(`Server HTTP ${response.status}: ${message}`);
  }
  if (!response.body) throw Error('The server returned an empty response');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let pending = '', completed = false;
  const consume = line => {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    onEvent(event);
    if (event.type === 'success' || event.type === 'error') completed = true;
  };
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    pending += decoder.decode(value, {stream: true});
    let index;
    while ((index = pending.indexOf('\n')) !== -1) { consume(pending.slice(0, index)); pending = pending.slice(index + 1); }
  }
  pending += decoder.decode();
  if (pending.trim()) consume(pending);
  if (!completed) throw Error('The server ended the response without a success or error event');
}

$('analyze').addEventListener('click', async () => {
  const fields = fieldData();
  if (!fields.description) { $('error').textContent = 'Enter an issue description first.'; return; }
  resetMessages(); setBusy(true); streamedText = '';
  $('result').textContent = 'Waiting for the first part of the reply...';
  $('status').textContent = 'Connecting to local server...';
  try { await streamRequest('/analyze', {...fields, model: $('model').value}, handleEvent); }
  catch (err) { $('error').textContent = errorMessage(err); $('status').textContent = 'Connection or response error'; $('result').textContent = 'No feedback returned.'; }
  finally { setBusy(false); }
});

$('compare').addEventListener('click', async () => {
  if (!confirm('This runs the whole baseline task set on both models (about 10 Gemini API requests) and may incur charges. Continue?')) return;
  resetMessages(); setBusy(true);
  $('status').textContent = 'Comparing models on the baseline task set. This may take a few minutes...';
  $('result').textContent = 'Waiting for comparison...';
  try {
    const response = await fetch(BASE + '/compare', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'});
    const data = await response.json();
    if (!response.ok) throw Error(data.error || `HTTP ${response.status}`);
    const table = document.createElement('table');
    const header = document.createElement('tr');
    for (const name of ['Model', 'Success', 'Valid 1st try', 'Avg ms', 'Avg cost']) { const th = document.createElement('th'); th.textContent = name; header.append(th); }
    table.append(header);
    for (const row of data.results) {
      const tr = document.createElement('tr');
      const cells = [row.model, `${row.success}/${row.tasks}`, `${row.valid_first_try}/${row.tasks}`, row.average_latency_ms, formatUsd(row.average_cost_usd)];
      for (const value of cells) { const td = document.createElement('td'); td.textContent = String(value); tr.append(td); }
      table.append(tr);
    }
    $('metrics').replaceChildren(table);
    $('result').textContent = JSON.stringify(data.results, null, 2);
    $('status').textContent = 'Comparison complete. Costs are estimates from list prices.';
  } catch (err) { $('error').textContent = errorMessage(err); $('status').textContent = 'Comparison failed'; $('result').textContent = 'No comparison returned.'; }
  finally { setBusy(false); }
});

$('capture').addEventListener('click', () => {
  const fields = fieldData(), now = new Date();
  const two = n => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}_${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  const filename = [fields.project, fields.issue_type, fields.severity, fields.case_id, stamp].map(safeName).join('_') + '.png';
  chrome.tabs.captureVisibleTab(null, {format: 'png'}, dataUrl => {
    if (chrome.runtime.lastError || !dataUrl) { $('error').textContent = chrome.runtime.lastError?.message || 'Screenshot capture failed'; return; }
    const link = document.createElement('a'); link.href = dataUrl; link.download = filename; link.click();
    $('status').textContent = `Screenshot saved: ${filename}`;
  });
});
