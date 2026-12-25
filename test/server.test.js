'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {handler}=require('../server.js');
async function withServer(run){const server=http.createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));try{return await run('http://127.0.0.1:'+server.address().port)}finally{await new Promise(r=>server.close(r))}}
test('API health endpoint reports SQLite storage',async()=>withServer(async base=>{const res=await fetch(base+'/api/health');assert.equal(res.status,200);const data=await res.json();assert.equal(data.ok,true);assert.equal(data.service,'colovario-api');assert.equal(data.storage,'sqlite')}));
test('hidden data directory is not served as a static asset',async()=>withServer(async base=>{const res=await fetch(base+'/.data/colovario.sqlite');assert.equal(res.status,404)}));
test('project API stores settings and a JPEG asset, updates, reads and deletes it',async()=>withServer(async base=>{
 const invalid=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:' '})});assert.equal(invalid.status,422);
 const invalidImage=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:'Invalid image',imageData:'data:image/png;base64,AAAA'})});assert.equal(invalidImage.status,422);
 const imageData='data:image/jpeg;base64,/9j/2Q==';
 const created=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:'CI test project',imageData,settings:{canvasSize:'40x50',fitMode:'contain',cropX:25,cropY:70,zoom:125,colorCount:18,minAreaMm2:4}})});
 assert.equal(created.status,201);const payload=await created.json(),id=payload.item.id;assert.equal(payload.item.hasImage,true);assert.equal(payload.item.settings.colorCount,18);assert.equal(payload.item.settings.fitMode,'contain');assert.equal(payload.item.settings.cropX,25);
 const listed=await fetch(base+'/api/projects');assert.equal((await listed.json()).items.some(p=>p.id===id),true);
 const read=await fetch(base+'/api/projects/'+id);assert.equal(read.status,200);assert.equal((await read.json()).item.title,'CI test project');
 const image=await fetch(base+'/api/projects/'+id+'/image');assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/jpeg');assert.deepEqual([...new Uint8Array(await image.arrayBuffer())],[255,216,255,217]);
 const updated=await fetch(base+'/api/projects/'+id,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({title:'Renamed project',settings:{canvasSize:'30x40',colorCount:10}})});assert.equal(updated.status,200);const changed=(await updated.json()).item;assert.equal(changed.title,'Renamed project');assert.equal(changed.settings.canvasSize,'30x40');assert.equal(changed.hasImage,true);
 const removed=await fetch(base+'/api/projects/'+id,{method:'DELETE'});assert.equal(removed.status,200);
 const missing=await fetch(base+'/api/projects/'+id+'/image');assert.equal(missing.status,404);
}));

test('static modules use JavaScript MIME and security headers are present',async()=>withServer(async base=>{
 const res=await fetch(base+'/app.mjs');assert.equal(res.status,200);assert.match(res.headers.get('content-type'),/text\/javascript/);assert.equal(res.headers.get('x-content-type-options'),'nosniff');assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);
}));
test('API rejects malformed JSON and oversized request bodies',async()=>withServer(async base=>{
 const malformed=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:'{'});
 assert.equal(malformed.status,400);
 const large=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:' '.repeat(4*1024*1024+1)});
 assert.equal(large.status,413);
}));
test('static path traversal is rejected',async()=>withServer(async base=>{
 const res=await fetch(base+'/%2e%2e/server.js');assert.ok([403,404].includes(res.status));
}));
