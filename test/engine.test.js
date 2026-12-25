'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../engine.js');
test('RGB to Lab returns finite perceptual coordinates',()=>{const v=E.rgbToLab(255,0,0);assert.equal(v.length,3);assert.ok(v.every(Number.isFinite));assert.ok(v[0]>40&&v[0]<60)});
test('quantize creates a label for every source pixel and a bounded palette',()=>{const d=new Uint8ClampedArray([255,0,0,255,0,255,0,255,0,0,255,255,250,0,0,255]);const q=E.quantize(d,2,2,3,4);assert.equal(q.labels.length,4);assert.ok(q.palette.length<=3);assert.ok([...q.labels].every(x=>x<q.palette.length))});
test('components detects disconnected regions with the same color',()=>{const c=E.components(Uint8Array.from([0,1,1,0]),4,1);assert.equal(c.length,3);assert.deepEqual(c.map(x=>x.area),[1,2,1])});
test('organic boundary smoothing rounds isolated pixel corners without deleting the region',()=>{
 const labels=new Uint8Array(25);
 for(let y=1;y<=3;y++)for(let x=1;x<=3;x++)labels[y*5+x]=1;
 const smoothed=E.smoothRegionBoundaries(labels,5,5,1);
 assert.equal(smoothed[6],0);
 assert.equal(smoothed[12],1);
 assert.equal(E.components(smoothed,5,5).find(r=>r.color===1).area,5);
 assert.equal(smoothed[7],1);
 assert.equal(smoothed[11],1);
 assert.equal(labels[6],1);
});
test('organic boundary smoothing preserves a one-pixel bridge between region halves',()=>{
 const labels=new Uint8Array(15);
 for(let x=0;x<5;x++)labels[5+x]=1;
 const smoothed=E.smoothRegionBoundaries(labels,5,3,1);
 assert.equal(smoothed[7],1);
 assert.equal(E.components(smoothed,5,3).filter(r=>r.color===1).length,1);
});
test('physical region dimension validation flags only regions beyond configured limits',()=>{
 const regions=[
  {id:0,bounds:{minX:1,maxX:3,minY:2,maxY:3}},
  {id:1,bounds:{minX:5,maxX:6,minY:1,maxY:2}}
 ];
 const oversized=E.validateRegionDimensions(regions,10,8,10,8,25,25);
 assert.deepEqual(oversized.map(r=>r.id),[0]);
 assert.equal(oversized[0].widthMm,30);
 assert.equal(oversized[0].heightMm,20);
});
test('physical region dimension validation reports undersized width and height independently',()=>{
 const regions=[
  {id:0,bounds:{minX:1,maxX:3,minY:2,maxY:3}},
  {id:1,bounds:{minX:5,maxX:6,minY:1,maxY:2}}
 ];
 const violations=E.validateRegionDimensions(regions,10,8,10,8,0,0,25,25);
 assert.deepEqual(violations.map(r=>r.id),[0,1]);
 assert.equal(violations[0].widthMm,30);
 assert.equal(violations[0].heightMm,20);
 assert.equal(violations[0].tooNarrow,false);
 assert.equal(violations[0].tooShort,true);
 assert.equal(violations[1].tooNarrow,true);
 assert.equal(violations[1].tooShort,true);
});
test('physical dimension validation rejects invalid canvas geometry',()=>{
 assert.throws(()=>E.validateRegionDimensions([],0,8,10,8),/ölçüleri geçersiz/);
 assert.throws(()=>E.validateRegionDimensions([],10,8,0,8),/tuval ölçüleri geçersiz/);
});
test('physical dimension validation rejects contradictory minimum and maximum limits',()=>{
 const regions=[{id:0,bounds:{minX:0,maxX:2,minY:0,maxY:2}}];
 assert.throws(()=>E.validateRegionDimensions(regions,10,10,10,10,20,0,30,0),/maksimum ölçüden büyük olamaz/);
});
test('physical region dimension validation is disabled when both limits are zero',()=>{
 const regions=[{id:0,bounds:{minX:0,maxX:9,minY:0,maxY:7}}];
 assert.deepEqual(E.validateRegionDimensions(regions,10,8,10,8,0,0),[]);
});
test('small isolated component is merged into the strongest adjacent color',()=>{const a=Uint8Array.from([0,0,1,0,0,0,0,0,0]),r=E.mergeSmallRegions(a,3,3,2);assert.equal(r.labels[2],0);assert.equal(r.merged,1)});
test('renderTemplate produces a canvas with nonzero dimensions',()=>{const canvas={getContext(){return {fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){},set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){},set textAlign(v){},set textBaseline(v){},set font(v){}}}};E.renderTemplate(canvas,Uint8Array.from([0,0,1,1]),2,2,[[255,0,0],[0,0,255]],E.components(Uint8Array.from([0,0,1,1]),2,2));assert.equal(canvas.width,6);assert.equal(canvas.height,6)});

test('small-region merge prefers the perceptually closer adjacent color when borders tie',()=>{
 const labels=Uint8Array.from([0,0,1,0,2,1,0,1,1]);
 const palette=[[240,10,10],[0,0,255],[250,0,0]];
 const result=E.mergeSmallRegions(labels,3,3,2,8,palette);
 assert.equal(result.labels[4],0);
});
test('small adjacent regions choose targets from one stable geometry snapshot',()=>{
 const labels=Uint8Array.from([
  0,0,1,2,3,3,
  0,0,1,2,3,3,
  0,0,1,2,3,3
 ]);
 const palette=[[255,0,0],[240,10,10],[10,10,240],[0,0,255]];
 const result=E.mergeSmallRegions(labels,6,3,4,8,palette);
 for(let y=0;y<3;y++){
  assert.deepEqual([...result.labels.slice(y*6,y*6+3)],[0,0,0]);
  assert.deepEqual([...result.labels.slice(y*6+3,y*6+6)],[3,3,3]);
 }
 assert.equal(result.remainingSmall,0);
 assert.equal(result.merged,2);
});
test('small-region merge resolves a chain into its final viable neighbor in one pass',()=>{
 const labels=Uint8Array.from([0,1,2,3,3,3,3]);
 const result=E.mergeSmallRegions(labels,7,1,4,1);
 assert.deepEqual([...result.labels],[3,3,3,3,3,3,3]);
 assert.equal(result.merged,3);
 assert.equal(result.remainingSmall,0);
});
test('minimum-region merge is stable when there are no small regions',()=>{const a=Uint8Array.from([0,0,1,1]);const r=E.mergeSmallRegions(a,2,2,1);assert.equal(r.merged,0);assert.deepEqual([...r.labels],[0,0,1,1])});

test('reports isolated regions that cannot meet minimum area',()=>{const r=E.mergeSmallRegions(Uint8Array.from([0,0,0,0]),2,2,9);assert.equal(r.remainingSmall,1)});

test('quantize compacts unused and duplicate palette entries',()=>{
 const pixels=new Uint8ClampedArray(8*4);
 for(let i=0;i<8;i++){pixels[i*4]=120;pixels[i*4+1]=80;pixels[i*4+2]=40;pixels[i*4+3]=255}
 const q=E.quantize(pixels,8,1,12,5);
 assert.equal(q.palette.length,1);
 assert.ok([...q.labels].every(v=>v===0));
});
test('renderTemplate applies the selected physical line width',()=>{
 let lineWidth=0;
 const ctx={fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){},measureText(){return {width:4}},set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){lineWidth=v},set textAlign(v){},set textBaseline(v){},set font(v){}};
 const canvas={getContext(){return ctx}},labels=new Uint8Array(40);
 E.renderTemplate(canvas,labels,20,2,[[255,0,0]],E.components(labels,20,2),7,.5,1);
 assert.ok(lineWidth>0.75);
});

test('components chooses a deepest interior pixel for a solid region',()=>{
 const w=7,h=7,labels=new Uint8Array(w*h);
 for(let y=1;y<6;y++)for(let x=1;x<6;x++)labels[y*w+x]=1;
 const region=E.components(labels,w,h).find(r=>r.color===1);
 const anchor=E.interiorAnchor(region,labels,w,h);
 assert.deepEqual({x:anchor.x,y:anchor.y},{x:3,y:3});
 assert.equal(anchor.depth,3);
});
test('quantize sampling includes the final source pixel',()=>{
 const pixels=new Uint8ClampedArray([0,0,0,255,0,0,0,255,0,0,0,255,255,255,255,255]);
 const q=E.quantize(pixels,4,1,2,5);
 assert.ok(q.palette.some(rgb=>rgb.every(v=>v===255)));
});

test('renderTemplate does not place a label across a neighboring color region',()=>{
 let drawn=0;
 const ctx={fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){drawn++},measureText(){return {width:4}},set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){},set textAlign(v){},set textBaseline(v){},set font(v){}};
 const canvas={getContext(){return ctx}},w=12,h=12,labels=new Uint8Array(w*h);
 for(let y=2;y<10;y++)for(let x=2;x<10;x++)labels[y*w+x]=1;
 const regions=E.components(labels,w,h);
 const result=E.renderTemplate(canvas,labels,w,h,[[220,220,220],[30,30,30]],regions);
 assert.equal(result.drawnLabels,1);
 assert.equal(drawn,1);
});

test('components can skip pixel-order and interior-distance buffers for fast analysis',()=>{
 const labels=Uint8Array.from([0,0,1,1]),regions=E.components(labels,4,1,{anchors:false,pixelOrder:false});
 assert.equal(regions.pixelOrder,undefined);
 assert.equal(regions.length,2);
 assert.equal(regions.reduce((sum,r)=>sum+r.area,0),4);
});

test('buildPrintPdf creates a physical-size vector PDF',()=>{
 const w=12,h=12,labels=new Uint8Array(w*h);
 for(let y=2;y<10;y++)for(let x=2;x<10;x++)labels[y*w+x]=1;
 const regions=E.components(labels,w,h),bytes=E.buildPrintPdf(labels,w,h,regions,10,20,.18),pdf=new TextDecoder().decode(bytes);
 assert.ok(pdf.startsWith('%PDF-1.4'));
 assert.ok(pdf.includes('/MediaBox [0 0 283.465 566.929]'));
 assert.ok(pdf.includes('/Subtype /Type1'));
 assert.ok(pdf.endsWith('%%EOF'));
});

test('print PDF has valid byte offsets and a consistent content stream length',()=>{
 const w=8,h=6,labels=new Uint8Array(w*h);
 for(let y=1;y<5;y++)for(let x=1;x<7;x++)labels[y*w+x]=1;
 const regions=E.components(labels,w,h),pdf=new TextDecoder().decode(E.buildPrintPdf(labels,w,h,regions,30,40,.18));
 const startxref=Number(pdf.match(/startxref\n(\d+)/)?.[1]);
 assert.ok(Number.isInteger(startxref)&&startxref>0);
 assert.equal(pdf.slice(startxref,startxref+4),'xref');
 const xrefLines=pdf.slice(startxref).split('\n'),objectCount=Number(xrefLines[1].split(' ')[1]);
 for(let id=1;id<objectCount;id++){
  const offset=Number(xrefLines[2+id].slice(0,10));
  assert.ok(pdf.slice(offset).startsWith(id+' 0 obj'),'xref entry '+id+' must point to its object');
 }
 const streamMatch=pdf.match(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/);
 assert.ok(streamMatch,'PDF content stream must exist');
 assert.equal(streamMatch[2].length,Number(streamMatch[1]));
 assert.ok(pdf.includes('0.51 w'),'PDF line width must preserve the requested physical width');
});
test('print PDF rejects invalid physical page dimensions',()=>{
 const labels=new Uint8Array(4),regions=E.components(labels,2,2);
 assert.throws(()=>E.buildPrintPdf(labels,2,2,regions,0,10),/PDF|ölçü/);
});
test('connected components cover every pixel exactly once',()=>{
 const labels=Uint8Array.from([0,1,1,0,0,1,1,0,2,2,2,2]),regions=E.components(labels,4,3),seen=new Uint8Array(labels.length);
 for(const r of regions)for(let i=r.start;i<r.start+r.area;i++){const p=regions.pixelOrder[i];assert.equal(seen[p],0);seen[p]=1;assert.equal(labels[p],r.color)}
 assert.ok([...seen].every(v=>v===1));
 assert.equal(regions.reduce((sum,r)=>sum+r.area,0),labels.length);
});
test('quantize keeps a compact palette for a deterministic three-color image',()=>{
 const pixels=new Uint8ClampedArray(64*64*4);
 for(let y=0;y<64;y++)for(let x=0;x<64;x++){const i=(y*64+x)*4,c=x<22? [255,0,0]:x<44?[0,255,0]:[0,0,255];pixels[i]=c[0];pixels[i+1]=c[1];pixels[i+2]=c[2];pixels[i+3]=255}
 const q=E.quantize(pixels,64,64,12,8);
 assert.equal(q.palette.length,3);
 assert.ok([...q.labels].every(v=>v<q.palette.length));
});

test('renderTemplate accepts manual region label positions',()=>{
 let drawn=0;
 const ctx={fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){drawn++},measureText(){return {width:4}},set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){},set textAlign(v){},set textBaseline(v){},set font(v){}};
 const canvas={getContext(){return ctx}},w=12,h=12,labels=new Uint8Array(w*h);
 for(let y=2;y<10;y++)for(let x=2;x<10;x++)labels[y*w+x]=1;
 const regions=E.components(labels,w,h),region=regions.find(r=>r.color===1),positions={[region.id]:{x:4,y:4}};
 const result=E.renderTemplate(canvas,labels,w,h,[[220,220,220],[30,30,30]],regions,7,.18,40,3,positions);
 assert.ok(result.drawnRegionIds.includes(region.id));
 assert.equal(drawn,1);
});

test('organic smoothing preserves a concave U-shaped region and its open channel',()=>{
 const w=11,h=11,labels=new Uint8Array(w*h);
 for(let y=2;y<=8;y++){labels[y*w+3]=1;labels[y*w+7]=1}
 for(let y=7;y<=8;y++)for(let x=3;x<=7;x++)labels[y*w+x]=1;
 const smoothed=E.smoothRegionBoundaries(labels,w,h,1);
 assert.equal(E.components(smoothed,w,h).filter(r=>r.color===1).length,1);
 assert.equal(smoothed[4*w+5],0);
 assert.equal(smoothed[5*w+5],0);
 assert.ok([...smoothed].every(v=>v===0||v===1));
});
test('organic smoothing preserves straight boundary runs and solid region interiors',()=>{
 const w=9,h=9,labels=new Uint8Array(w*h);
 for(let y=2;y<=6;y++)for(let x=2;x<=6;x++)labels[y*w+x]=1;
 const smoothed=E.smoothRegionBoundaries(labels,w,h,1);
 assert.equal(smoothed[2*w+4],1);
 assert.equal(smoothed[4*w+4],1);
 assert.equal(smoothed[6*w+4],1);
 assert.equal(E.components(smoothed,w,h).filter(r=>r.color===1).length,1);
});

test('organic smoothing keeps a ring connected without filling its interior',()=>{
 const w=15,h=15,labels=new Uint8Array(w*h);
 for(let y=2;y<=12;y++)for(let x=2;x<=12;x++)if(x<=3||x>=11||y<=3||y>=11)labels[y*w+x]=1;
 const smoothed=E.smoothRegionBoundaries(labels,w,h,1);
 assert.equal(E.components(smoothed,w,h).filter(r=>r.color===1).length,1);
 assert.equal(smoothed[7*w+7],0);
 assert.equal(smoothed[7*w+8],0);
});

test('organic smoothing removes an isolated interior speckle without introducing labels',()=>{
 const w=9,h=9,labels=new Uint8Array(w*h);
 for(let y=2;y<=6;y++)for(let x=2;x<=6;x++)labels[y*w+x]=1;
 labels[4*w+4]=2;
 const smoothed=E.smoothRegionBoundaries(labels,w,h,1);
 assert.equal(smoothed[4*w+4],1);
 assert.ok([...smoothed].every(v=>v===0||v===1||v===2));
 assert.equal(E.components(smoothed,w,h).filter(r=>r.color===1).length,1);
});
test('organic smoothing does not modify pixels on the image frame',()=>{
 const w=7,h=7,labels=new Uint8Array(w*h);
 for(let x=0;x<w;x++){labels[x]=1;labels[(h-1)*w+x]=1}
 for(let y=0;y<h;y++){labels[y*w]=1;labels[y*w+w-1]=1}
 const smoothed=E.smoothRegionBoundaries(labels,w,h,1);
 for(let x=0;x<w;x++){assert.equal(smoothed[x],1);assert.equal(smoothed[(h-1)*w+x],1)}
 for(let y=0;y<h;y++){assert.equal(smoothed[y*w],1);assert.equal(smoothed[y*w+w-1],1)}
});

test('organic smoothing preserves the endpoint of a one-pixel-wide connected tendril',()=>{
 const w=11,h=9,labels=new Uint8Array(w*h);
 for(let x=2;x<=7;x++)labels[4*w+x]=1;
 const smoothed=E.smoothRegionBoundaries(labels,w,h,1);
 assert.equal(smoothed[4*w+2],1);
 assert.equal(smoothed[4*w+3],1);
 assert.equal(E.components(smoothed,w,h).filter(r=>r.color===1).length,1);
});

test('organic smoothing never increases per-color component counts across deterministic noisy masks',()=>{
 const w=24,h=24;
 let seed=0x51f15e;
 const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/0x100000000};
 for(let sample=0;sample<40;sample++){
  const labels=new Uint8Array(w*h);
  for(let i=0;i<labels.length;i++)labels[i]=Math.floor(random()*3);
  const before=E.components(labels,w,h,{anchors:false,pixelOrder:false});
  const after=E.components(E.smoothRegionBoundaries(labels,w,h,1),w,h,{anchors:false,pixelOrder:false});
  for(let color=0;color<3;color++){
   const beforeCount=before.filter(r=>r.color===color).length;
   const afterCount=after.filter(r=>r.color===color).length;
   assert.ok(afterCount<=beforeCount, 'smoothing increased component count for color '+color+' in sample '+sample);
  }
 }
});
test('organic smoothing handles a fragmented medium-resolution image deterministically',()=>{
 const w=192,h=192,labels=new Uint8Array(w*h);let seed=0x6d2b79f5;
 for(let i=0;i<labels.length;i++){seed=(seed*1664525+1013904223)>>>0;labels[i]=(seed>>>29)&3}
 const first=E.smoothRegionBoundaries(labels,w,h,2),second=E.smoothRegionBoundaries(labels,w,h,2);
 assert.equal(first.length,w*h);
 assert.deepEqual(first,second);
 assert.ok([...first].every(value=>value>=0&&value<=3));
});
test('organic smoothing is deterministic and does not mutate its input over repeated passes',()=>{
 const w=17,h=17,labels=new Uint8Array(w*h);
 for(let y=2;y<15;y++)for(let x=2;x<15;x++)labels[y*w+x]=((x+y)%5===0)?2:1;
 const original=labels.slice(),a=E.smoothRegionBoundaries(labels,w,h,2),b=E.smoothRegionBoundaries(labels,w,h,2);
 assert.deepEqual(a,b);
 assert.deepEqual(labels,original);
 assert.ok([...a].every(v=>v===0||v===1||v===2));
});

test('organic smoothing preserves complex C contours and a separate one-pixel serpentine path',()=>{
 const w=21,h=17,labels=new Uint8Array(w*h);
 // A thick C-shaped contour with a deliberately open center.
 for(let y=2;y<=11;y++)for(let x=3;x<=4;x++)labels[y*w+x]=1;
 for(let y=2;y<=3;y++)for(let x=3;x<=12;x++)labels[y*w+x]=1;
 for(let y=10;y<=11;y++)for(let x=3;x<=12;x++)labels[y*w+x]=1;
 // A separate, connected, one-pixel-wide path with alternating turns.
 const path=[[6,14],[7,14],[8,14],[8,13],[8,12],[9,12],[10,12],[10,13],[10,14],[11,14],[12,14],[12,13],[12,12],[13,12],[14,12]];
 for(const [x,y] of path)labels[y*w+x]=2;
 const smoothed=E.smoothRegionBoundaries(labels,w,h,2);
 assert.equal(E.components(smoothed,w,h).filter(r=>r.color===1).length,1);
 assert.equal(E.components(smoothed,w,h).filter(r=>r.color===2).length,1);
 assert.equal(smoothed[6*w+8],0,'the C contour must keep its open center');
 assert.equal(smoothed[path[0][1]*w+path[0][0]],2,'the serpentine path start must remain');
 assert.equal(smoothed[path[path.length-1][1]*w+path[path.length-1][0]],2,'the serpentine path end must remain');
 for(const [x,y] of path)assert.equal(smoothed[y*w+x],2,`the thin path pixel at ${x},${y} must remain after two passes`);
 assert.ok([...smoothed].every(v=>v===0||v===1||v===2));
});
test('renderTemplate searches for a readable automatic label position in irregular regions',()=>{
 const w=20,h=12,labels=new Uint8Array(w*h);
 for(let y=2;y<=9;y++)for(let x=2;x<=17;x++)labels[y*w+x]=1;
 const regions=E.components(labels,w,h),region=regions.find(r=>r.color===1);
 region.anchorX=1;region.anchorY=1;
 let drawn=0;
 const ctx={fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){drawn++},measureText(){return {width:4}},set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){},set textAlign(v){},set textBaseline(v){},set font(v){}};
 const canvas={getContext(){return ctx}};
 const result=E.renderTemplate(canvas,labels,w,h,[[255,255,255],[0,0,0]],regions);
 assert.ok(result.drawnRegionIds.includes(region.id));
 assert.ok(drawn>0);
});
test('renderTemplate does not override an explicitly requested manual label position',()=>{
 const w=20,h=12,labels=new Uint8Array(w*h);
 for(let y=2;y<=9;y++)for(let x=2;x<=17;x++)labels[y*w+x]=1;
 const regions=E.components(labels,w,h),region=regions.find(r=>r.color===1);
 let drawn=0;
 const ctx={fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){drawn++},measureText(){return {width:4}},set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){},set textAlign(v){},set textBaseline(v){},set font(v){}};
 const canvas={getContext(){return ctx}};
 const result=E.renderTemplate(canvas,labels,w,h,[[255,255,255],[0,0,0]],regions,7,.18,40,3,{[region.id]:{x:1,y:1}});
 assert.ok(!result.drawnRegionIds.includes(region.id));
});
test('PDF export finds an automatic label position when the region anchor is outside the region',()=>{
 const w=20,h=12,labels=new Uint8Array(w*h);
 for(let y=2;y<=9;y++)for(let x=2;x<=17;x++)labels[y*w+x]=1;
 const regions=E.components(labels,w,h),region=regions.find(r=>r.color===1);
 region.anchorX=1;region.anchorY=1;
 const pdf=new TextDecoder().decode(E.buildPrintPdf(labels,w,h,regions,40,50));
 assert.match(pdf,/\(2\) Tj/);
});
test('PDF export respects a manual label position instead of silently relocating it',()=>{
 const w=20,h=12,labels=new Uint8Array(w*h);
 for(let y=2;y<=9;y++)for(let x=2;x<=17;x++)labels[y*w+x]=1;
 const regions=E.components(labels,w,h),region=regions.find(r=>r.color===1);
 const pdf=new TextDecoder().decode(E.buildPrintPdf(labels,w,h,regions,40,50,.18,{[region.id]:{x:1,y:1}}));
 assert.doesNotMatch(pdf,/\(2\) Tj/);
});

test('PDF label font size matches the high-resolution PNG physical font size',()=>{
 const w=120,h=100,labels=new Uint8Array(w*h);
 for(let y=30;y<33;y++)for(let x=30;x<34;x++)labels[y*w+x]=1;
 const regions=E.components(labels,w,h).filter(region=>region.color===1);
 const canvasFonts=[];
 const ctx={fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){},measureText(){return {width:4}},set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){},set textAlign(v){},set textBaseline(v){},set font(v){canvasFonts.push(v)}};
 const canvas={getContext(){return ctx}};
 E.renderTemplate(canvas,labels,w,h,[[255,255,255],[0,0,0]],regions,7,.18,40,5);
 const pngFont=Number(canvasFonts[canvasFonts.length-1].match(/([0-9.]+)px/)[1]),scale=Math.max(1,Math.min(5,Math.floor(4000/Math.max(w,h)),Math.floor(Math.sqrt(16000000/(w*h))))),pagePixel=Math.min(40*72/2.54/w,50*72/2.54/h);
 const expected=pngFont*pagePixel/scale,pdf=new TextDecoder().decode(E.buildPrintPdf(labels,w,h,regions,40,50));
 const pdfFonts=[...pdf.matchAll(/BT \/F1 ([0-9.]+) Tf/g)],actual=Number(pdfFonts[pdfFonts.length-1][1]);
 assert.ok(Math.abs(actual-expected)<.001, 'PDF font '+actual+'pt should match PNG physical font '+expected+'pt');
});


test('organic smoothing preserves an elliptical closed contour and its measured bounds',()=>{
 const w=31,h=25,labels=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=(x-15)/11,dy=(y-12)/8;
  if(dx*dx+dy*dy<=1)labels[y*w+x]=1;
 }
 const before=E.components(labels,w,h,{anchors:false,pixelOrder:false});
 const afterLabels=E.smoothRegionBoundaries(labels,w,h,2);
 const after=E.components(afterLabels,w,h,{anchors:false,pixelOrder:false});
 const source=before.find(r=>r.color===1),result=after.find(r=>r.color===1);
 assert.ok(result,'ellipse must remain present');
 assert.equal(after.filter(r=>r.color===1).length,1,'ellipse must remain one connected region');
 for(const key of ['minX','minY','maxX','maxY'])assert.ok(Math.abs(result.bounds[key]-source.bounds[key])<=1,'outer extent may move by at most one source pixel');
 assert.ok(Math.abs(result.area-source.area)/source.area<0.12,'smoothing must not materially distort the filled shape');
 assert.ok([...afterLabels].every(v=>v===0||v===1));
});

test('organic smoothing preserves an elliptical ring hole after two passes',()=>{
 const w=31,h=31,labels=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=(x-15)/12,dy=(y-15)/10,d=dx*dx+dy*dy;
  if(d<=1&&d>=0.48)labels[y*w+x]=1;
 }
 const smoothed=E.smoothRegionBoundaries(labels,w,h,2);
 const regions=E.components(smoothed,w,h,{anchors:false,pixelOrder:false});
 assert.equal(regions.filter(r=>r.color===1).length,1,'ring must remain connected');
 assert.equal(smoothed[15*w+15],0,'ring interior must remain empty');
 assert.equal(smoothed[15*w+16],0,'ring interior must not be pinched closed');
 assert.ok([...smoothed].every(v=>v===0||v===1));
});

test('organic smoothing keeps a narrow channel between nearby contours open',()=>{
 const w=23,h=17,labels=new Uint8Array(w*h);
 for(let y=3;y<=13;y++)for(let x=3;x<=8;x++)labels[y*w+x]=1;
 for(let y=3;y<=13;y++)for(let x=14;x<=19;x++)labels[y*w+x]=1;
 const smoothed=E.smoothRegionBoundaries(labels,w,h,2);
 for(let y=4;y<=12;y++)for(let x=9;x<=13;x++)assert.equal(smoothed[y*w+x],0,'the five-pixel channel must remain open');
 assert.equal(E.components(smoothed,w,h).filter(r=>r.color===1).length,2);
});


test('organic smoothing preserves the complete interior of an elliptical ring',()=>{
 const w=31,h=31,labels=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=(x-15)/12,dy=(y-15)/10,d=dx*dx+dy*dy;
  if(d<=1&&d>=0.48)labels[y*w+x]=1;
 }
 const smoothed=E.smoothRegionBoundaries(labels,w,h,2);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=(x-15)/12,dy=(y-15)/10;
  if(dx*dx+dy*dy<0.44)assert.equal(smoothed[y*w+x],0,'ring interior must remain empty at '+x+','+y);
 }
});

test('organic smoothing preserves a thin branch attached to a larger organic body',()=>{
 const w=25,h=17,labels=new Uint8Array(w*h);
 for(let y=3;y<=11;y++)for(let x=2;x<=10;x++)labels[y*w+x]=1;
 const branch=[[11,7],[12,7],[13,7],[13,6],[13,5],[14,5],[15,5],[16,5],[16,4],[16,3]];
 for(const [x,y] of branch)labels[y*w+x]=1;
 const smoothed=E.smoothRegionBoundaries(labels,w,h,2);
 for(const [x,y] of branch)assert.equal(smoothed[y*w+x],1,'attached thin branch pixel must survive at '+x+','+y);
 assert.equal(E.components(smoothed,w,h).filter(r=>r.color===1).length,1);
});


test('geometry metrics report exact area, perimeter, bounds and disconnected component count',()=>{
 const w=7,h=6,labels=new Uint8Array(w*h);
 for(let y=1;y<=3;y++)for(let x=1;x<=3;x++)labels[y*w+x]=1;
 labels[4*w+5]=1;
 const metric=E.measureGeometry(labels,w,h).find(item=>item.color===1);
 assert.equal(metric.area,10);
 assert.equal(metric.perimeter,16);
 assert.equal(metric.components,2);
 assert.deepEqual(metric.bounds,{minX:1,minY:1,maxX:5,maxY:4});
});

test('organic ellipse smoothing stays within area, perimeter and extent distortion budgets',()=>{
 const w=41,h=35,labels=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=(x-20)/15,dy=(y-17)/11;
  if(dx*dx+dy*dy<=1)labels[y*w+x]=1;
 }
 const before=E.measureGeometry(labels,w,h).find(item=>item.color===1);
 const smoothed=E.smoothRegionBoundaries(labels,w,h,2);
 const after=E.measureGeometry(smoothed,w,h).find(item=>item.color===1);
 assert.ok(after,'the measured shape must survive');
 assert.equal(after.components,before.components,'smoothing must not split or merge the measured region');
 assert.ok(Math.abs(after.area-before.area)/before.area<=0.12,'area distortion must stay at or below 12%');
 assert.ok(Math.abs(after.perimeter-before.perimeter)/before.perimeter<=0.15,'perimeter distortion must stay at or below 15%');
 for(const key of ['minX','minY','maxX','maxY'])assert.ok(Math.abs(after.bounds[key]-before.bounds[key])<=1,'extent drift must stay within one pixel');
});
