'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const E=require('../engine.js');
test('worker transfers component pixel order for automatic label fallback',()=>{
 let message=null;
 const context={self:{postMessage(data,transfer){message={data,transfer}}},importScripts(){context.ColovarioEngine=E}};
 const source=fs.readFileSync(path.join(__dirname,'..','worker.js'),'utf8');
 vm.runInNewContext(source,context);
 const pixels=new Uint8ClampedArray([
  220,40,40,255,220,40,40,255,
  220,40,40,255,220,40,40,255
 ]);
 context.self.onmessage({data:{pixels:pixels.buffer,width:2,height:2,colorCount:4,minPixels:1,canvasWidthCm:10,canvasHeightCm:10,maxWidthMm:0,maxHeightMm:0}});
 assert.ok(message,'worker should return a result');
 assert.ok(message.data.pixelOrder,'worker should include component pixel order');
 assert.deepEqual([...new Int32Array(message.data.pixelOrder)],[0,1,2,3]);
 assert.equal(message.transfer.length,3,'labels, region IDs and pixel order should be transferred');
});
