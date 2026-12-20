import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from './server.js';
import {validate,geminiSchema} from './schema.js';
const valid={project:'RoadMedian',issue_type:'Geometry Error',severity:'Medium',case_id:'CASE-123',description:'Barrier extends into buffer area',model:'gemini-3.5-flash-lite'};
const answer={issue_type:'Geometry Error',severity:'Medium',summary:'Barrier outside scope',recommended_action:'Review geometry and task boundary',requires_human_review:true};
async function withServer(mock,run) {
 const server=createServer({apiKey:'TEST_KEY_ONLY',fetchImpl:mock,logger:{log(){},error(){}}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url=`http://127.0.0.1:${server.address().port}`;
 try { await run(url); } finally { await new Promise(resolve=>server.close(resolve)); }
}
function mockSse(json) { return new Response(`data: ${JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify(json)}]}}],usageMetadata:{promptTokenCount:100,candidatesTokenCount:50}})}\n\n`,{status:200,headers:{'Content-Type':'text/event-stream'}}); }
test('strict local validation and Gemini-compatible schema',()=>{
 assert.equal(validate(answer),null);
 assert.match(validate({...answer,unexpected:'x'}),/Unexpected field/);
 assert.equal('additionalProperties' in geminiSchema,false);
});
test('health, successful Gemini analysis and model request payload',async()=>{
 let called=0;
 await withServer(async(url,opts)=>{called++;assert.match(url,/gemini-3\.5-flash-lite/);const payload=JSON.parse(opts.body);assert.equal('additionalProperties' in payload.generationConfig.responseSchema,false);return mockSse(answer);},async(base)=>{
  const health=await (await fetch(base+'/health')).json();assert.equal(health.api_key_configured,true);assert.equal(health.models[0],'gemini-3.5-flash-lite');
  const response=await fetch(base+'/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(valid)});
  assert.equal(response.status,200);
  const events=(await response.text()).trim().split('\n').map(JSON.parse);
  assert.equal(events.at(-1).type,'success');assert.equal(events.at(-1).data.summary,answer.summary);assert.equal(events.at(-1).estimated_cost_usd,null);
 });assert.equal(called,1);
});
test('404 is not retried and error is shown in stream',async()=>{
 let called=0;
 await withServer(async()=>{called++;return new Response(JSON.stringify({error:{message:'Model unavailable'}}),{status:404});},async(base)=>{
  const response=await fetch(base+'/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(valid)});
  const events=(await response.text()).trim().split('\n').map(JSON.parse);
  assert.equal(events.at(-1).type,'error');assert.match(events.at(-1).message,/404/);
 });assert.equal(called,1);
});
test('reject unsupported models and missing description',async()=>{
 await withServer(async()=>{throw Error('Must not call Gemini');},async(base)=>{
  for(const payload of [{...valid,model:'gemini-2.5-flash'},{...valid,description:''}]){
   const response=await fetch(base+'/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   assert.equal(response.status,400);
  }
 });
});
test('comparison uses 3 trials per model and no invented pricing',async()=>{
 let count=0;
 await withServer(async()=>{count++;return mockSse(answer);},async(base)=>{
  const response=await fetch(base+'/compare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(valid)});
  const data=await response.json();assert.equal(data.results.length,2);
  assert.deepEqual(data.results.map(r=>r.success),[3,3]);
  assert.equal(data.results[0].estimated_cost_usd,null);
 });assert.equal(count,6);
});
