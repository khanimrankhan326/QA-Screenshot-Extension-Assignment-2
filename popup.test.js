import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('./popup.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('./popup.html',import.meta.url),'utf8');
test('popup model IDs match the backend, old 2.5 labels are absent',()=>{
 assert.match(html,/value="gemini-3\.5-flash-lite"/);
 assert.match(html,/value="gemini-3\.5-flash"/);
 assert.doesNotMatch(html,/gemini-2\.5/);
});
test('Analyze button displays successful NDJSON feedback',async()=>{
 const listeners={};
 const ids=['project','issue','severity','caseid','description','model','capture','analyze','compare','error','status','result','metrics'];
 const elements=Object.fromEntries(ids.map(id=>[id,{value:'',textContent:'',disabled:false,addEventListener(event,callback){listeners[id+event]=callback;},replaceChildren(){this.textContent='';}}]));
 Object.assign(elements.project,{value:'RoadMedian'});Object.assign(elements.issue,{value:'Geometry Error'});Object.assign(elements.severity,{value:'Medium'});Object.assign(elements.caseid,{value:'CASE-123'});Object.assign(elements.description,{value:'Barrier geometry outside task'});Object.assign(elements.model,{value:'gemini-3.5-flash-lite'});
 let request;
 const event={type:'success',data:{summary:'Mock success'},attempts:1,latency_ms:40,estimated_cost_usd:0.0001,usage_tokens:{input:10,output:5}};
 const lines=[{type:'status',message:'Analyzing...'},{type:'chunk',text:'{"summ'},{type:'chunk',text:'ary":'},event].map(e=>JSON.stringify(e)).join('\n')+'\n';
 const fetchMock=async(url,options)=>{request={url,body:JSON.parse(options.body)};return new Response(lines,{status:200});};
 vm.runInNewContext(source,{document:{getElementById:id=>elements[id]},fetch:fetchMock,TextDecoder,console,chrome:{},confirm:()=>true});
 await listeners.analyzeclick();
 assert.equal(request.url,'http://127.0.0.1:8765/analyze');assert.equal(request.body.model,'gemini-3.5-flash-lite');
 assert.match(elements.result.textContent,/Mock success/);assert.match(elements.metrics.textContent,/\$0\.00010/);assert.match(elements.status.textContent,/Analysis complete/);
 assert.equal(elements.analyze.disabled,false);
});
