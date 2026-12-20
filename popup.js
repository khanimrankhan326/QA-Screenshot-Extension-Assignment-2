const $ = id => document.getElementById(id);
const BASE = 'http://127.0.0.1:8765';
const fieldData = () => ({project:$('project').value.trim() || 'Project',issue_type:$('issue').value.trim() || 'Issue',severity:$('severity').value,case_id:$('caseid').value.trim() || 'CaseID',description:$('description').value.trim()});
const safeName = text => text.replace(/[^a-zA-Z0-9_-]+/g,'_').slice(0,65) || 'NA';
function busy(state) { $('analyze').disabled=state; $('compare').disabled=state; }
function errorMessage(err) { return err instanceof Error ? err.message : String(err); }
function reset() { $('error').textContent=''; $('metrics').replaceChildren(); }
function handleEvent(event) {
  if (event.type === 'status') $('status').textContent = event.message;
  else if (event.type === 'retry') $('status').textContent = `Retrying after attempt ${event.attempt}: ${event.message}`;
  else if (event.type === 'success') {
    $('result').textContent = JSON.stringify(event.data,null,2);
    $('status').textContent = `Analysis complete. Valid JSON on attempt ${event.attempt}.`;
    $('metrics').textContent = `Latency: ${event.latency_ms} ms | Cost: not estimated`;
  } else if (event.type === 'error') {
    $('error').textContent = event.message || 'Analysis failed';
    $('status').textContent = 'Gemini analysis failed';
    $('result').textContent = 'No validated feedback returned.';
  }
}
async function streamRequest(path,payload,onEvent) {
  const response = await fetch(BASE+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if (!response.ok) {
    const text = await response.text();
    let message = text;
    try { message = JSON.parse(text).error || text; } catch {}
    throw Error(`Server HTTP ${response.status}: ${message}`);
  }
  if (!response.body) throw Error('The server returned an empty response');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let pending='',completed=false;
  const consume = line => {
    if (!line.trim()) return;
    const event=JSON.parse(line);
    onEvent(event);
    if (event.type === 'success' || event.type === 'error') completed=true;
  };
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    pending += decoder.decode(value,{stream:true});
    let index;
    while ((index=pending.indexOf('\n')) !== -1) { consume(pending.slice(0,index)); pending=pending.slice(index+1); }
  }
  pending += decoder.decode();
  if (pending.trim()) consume(pending);
  if (!completed) throw Error('The server ended the response without a success or error event');
}
$('analyze').addEventListener('click',async () => {
  const fields=fieldData();
  if (!fields.description) { $('error').textContent='Enter an issue description first.'; return; }
  reset();busy(true);$('result').textContent='Waiting for validated feedback...';$('status').textContent='Connecting to local server...';
  try { await streamRequest('/analyze',{...fields,model:$('model').value},handleEvent); }
  catch (err) { $('error').textContent=errorMessage(err);$('status').textContent='Connection or response error';$('result').textContent='No feedback returned.'; }
  finally { busy(false); }
});
$('compare').addEventListener('click',async () => {
  const fields=fieldData();
  if (!fields.description) { $('error').textContent='Enter an issue description first.';return; }
  if (!confirm('This runs 6 Gemini API requests and may incur charges. Continue?')) return;
  reset();busy(true);$('status').textContent='Comparing models. This may take several minutes...';$('result').textContent='Waiting for comparison...';
  try {
    const response=await fetch(BASE+'/compare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields)});
    const data=await response.json();
    if (!response.ok) throw Error(data.error || `HTTP ${response.status}`);
    const table=document.createElement('table');
    const header=document.createElement('tr');
    for (const name of ['Model','Valid','Success','Avg ms']) { const th=document.createElement('th');th.textContent=name;header.append(th); }
    table.append(header);
    for (const row of data.results) {
      const tr=document.createElement('tr');
      for (const value of [row.model,`${row.valid_json}/${row.trials}`,`${row.success}/${row.trials}`,row.average_latency_ms]) { const td=document.createElement('td');td.textContent=String(value);tr.append(td); }
      table.append(tr);
    }
    $('metrics').replaceChildren(table);
    $('result').textContent=JSON.stringify(data.results,null,2);
    $('status').textContent='Comparison complete. Pricing is not estimated.';
  } catch (err) { $('error').textContent=errorMessage(err);$('status').textContent='Comparison failed'; }
  finally { busy(false); }
});
$('capture').addEventListener('click',() => {
  const fields=fieldData(), now=new Date();
  const stamp=`${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`;
  const filename=[fields.project,fields.issue_type,fields.severity,fields.case_id,stamp].map(safeName).join('_')+'.png';
  chrome.tabs.captureVisibleTab(null,{format:'png'},dataUrl => {
    if (chrome.runtime.lastError || !dataUrl) { $('error').textContent=chrome.runtime.lastError?.message || 'Screenshot capture failed';return; }
    const link=document.createElement('a');link.href=dataUrl;link.download=filename;link.click();
    $('status').textContent=`Screenshot saved: ${filename}`;
  });
});
