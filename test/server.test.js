'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {handler}=require('../server.js');
async function withServer(run){const server=http.createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));try{return await run('http://127.0.0.1:'+server.address().port)}finally{await new Promise(r=>server.close(r))}}
test('API health endpoint reports SQLite storage',async()=>withServer(async base=>{const res=await fetch(base+'/api/health');assert.equal(res.status,200);const data=await res.json();assert.equal(data.ok,true);assert.equal(data.service,'colovario-api');assert.equal(data.storage,'sqlite')}));
test('hidden data directory is not served as a static asset',async()=>withServer(async base=>{const res=await fetch(base+'/.data/colovario.sqlite');assert.equal(res.status,404)}));
test('project API stores settings and a JPEG asset, updates, reads and deletes it',async()=>withServer(async base=>{
 const invalid=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:' '})});assert.equal(invalid.status,422);
 const invalidImage=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:'Invalid image',imageData:'data:image/png;base64,AAAA'})});assert.equal(invalidImage.status,422);
 const invalidTemplate=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:'Invalid template',templateData:'AAAA',templateMeta:{width:2,height:2,palette:[[0,0,0]],labelPositions:{}}})});assert.equal(invalidTemplate.status,422);
 const imageData='data:image/jpeg;base64,/9j/2Q==',templateData='AAEBAA==',templateMeta={width:2,height:2,palette:[[0,0,0],[255,255,255]],labelPositions:{0:{x:0,y:0}},generationStats:{mergedCount:3,remainingSmall:1,oversizedRegions:[{id:4,widthMm:75,heightMm:90}]}};
 const created=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:'CI test project',imageData,templateData,templateMeta,settings:{canvasSize:'40x50',fitMode:'contain',cropX:25,cropY:70,zoom:125,colorCount:18,minAreaMm2:4,minWidthMm:10,minHeightMm:12,maxWidthMm:75,maxHeightMm:90}})});
 assert.equal(created.status,201);const payload=await created.json(),id=payload.item.id;assert.equal(payload.item.hasImage,true);assert.equal(payload.item.hasTemplate,true);assert.equal(payload.item.templateMeta.width,2);assert.equal(payload.item.settings.colorCount,18);assert.equal(payload.item.settings.fitMode,'contain');assert.equal(payload.item.settings.cropX,25);assert.equal(payload.item.settings.minWidthMm,10);assert.equal(payload.item.settings.minHeightMm,12);assert.equal(payload.item.settings.maxWidthMm,75);assert.equal(payload.item.settings.maxHeightMm,90);assert.deepEqual(payload.item.templateMeta.generationStats.oversizedRegions,[{id:4,widthMm:75,heightMm:90}]);
 const listed=await fetch(base+'/api/projects');assert.equal((await listed.json()).items.some(p=>p.id===id),true);
 const read=await fetch(base+'/api/projects/'+id);assert.equal(read.status,200);assert.equal((await read.json()).item.title,'CI test project');
 const image=await fetch(base+'/api/projects/'+id+'/image');assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/jpeg');assert.deepEqual([...new Uint8Array(await image.arrayBuffer())],[255,216,255,217]);
 const template=await fetch(base+'/api/projects/'+id+'/template');assert.equal(template.status,200);assert.deepEqual([...new Uint8Array(await template.arrayBuffer())],[0,1,1,0]);
 const updated=await fetch(base+'/api/projects/'+id,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({title:'Renamed project',settings:{canvasSize:'30x40',colorCount:10}})});assert.equal(updated.status,200);const changed=(await updated.json()).item;assert.equal(changed.title,'Renamed project');assert.equal(changed.settings.canvasSize,'30x40');assert.equal(changed.hasImage,true);
 const removed=await fetch(base+'/api/projects/'+id,{method:'DELETE'});assert.equal(removed.status,200);
 const missing=await fetch(base+'/api/projects/'+id+'/image');assert.equal(missing.status,404);const missingTemplate=await fetch(base+'/api/projects/'+id+'/template');assert.equal(missingTemplate.status,404);
}));

test('project API accepts combined image and template assets within their individual limits',async()=>withServer(async base=>{
 const image=Buffer.alloc(2.3*1024*1024);image.set([0xff,0xd8,0xff]);
 const template=Buffer.alloc(1100000);
 const body=JSON.stringify({title:'Large project assets',imageData:'data:image/jpeg;base64,'+image.toString('base64'),templateData:template.toString('base64'),templateMeta:{width:1100,height:1000,palette:[[255,255,255]],labelPositions:{}},settings:{}});
 assert.ok(Buffer.byteLength(body)>4*1024*1024);
 const response=await fetch(base+'/api/projects',{method:'POST',headers:{'content-type':'application/json'},body});
 assert.equal(response.status,201);
 const {item}=await response.json();
 assert.equal(item.hasImage,true);
 assert.equal(item.hasTemplate,true);
 const removed=await fetch(base+'/api/projects/'+item.id,{method:'DELETE'});
 assert.equal(removed.status,200);
}));
