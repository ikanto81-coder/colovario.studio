'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../engine.js');
test('RGB to Lab returns finite perceptual coordinates',()=>{const v=E.rgbToLab(255,0,0);assert.equal(v.length,3);assert.ok(v.every(Number.isFinite));assert.ok(v[0]>40&&v[0]<60)});
test('quantize creates a label for every source pixel and a bounded palette',()=>{const d=new Uint8ClampedArray([255,0,0,255,0,255,0,255,0,0,255,255,250,0,0,255]);const q=E.quantize(d,2,2,3,4);assert.equal(q.labels.length,4);assert.ok(q.palette.length<=3);assert.ok([...q.labels].every(x=>x<q.palette.length))});
test('components detects disconnected regions with the same color',()=>{const c=E.components(Uint8Array.from([0,1,1,0]),4,1);assert.equal(c.length,3);assert.deepEqual(c.map(x=>x.area),[1,2,1])});
test('small isolated component is merged into the strongest adjacent color',()=>{const a=Uint8Array.from([0,0,1,0,0,0,0,0,0]),r=E.mergeSmallRegions(a,3,3,2);assert.equal(r.labels[2],0);assert.equal(r.merged,1)});
test('SVG exports physical dimensions and unique cut boundaries',()=>{const a=Uint8Array.from([0,1,0,1]),s=E.buildCutSvg(a,2,2,30,40,.2);assert.match(s,/width="30cm"/);assert.match(s,/height="40cm"/);assert.match(s,/<path d=/);assert.ok((s.match(/M/g)||[]).length>0)});
test('renderTemplate produces a canvas with nonzero dimensions',()=>{const canvas={getContext(){return {fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){},set fillStyle(v){},set strokeStyle(v){},set lineWidth(v){},set textAlign(v){},set textBaseline(v){},set font(v){}}}};E.renderTemplate(canvas,Uint8Array.from([0,0,1,1]),2,2,[[255,0,0],[0,0,255]],E.components(Uint8Array.from([0,0,1,1]),2,2));assert.equal(canvas.width,6);assert.equal(canvas.height,6)});

test('HPGL export includes initialization, pen-up/down and physical plotter coordinates',()=>{const a=Uint8Array.from([0,1,0,1]),hp=E.buildHpgl(a,2,2,30,40);assert.ok(hp.startsWith('IN;SP1;PA;'));assert.ok(hp.includes('PD'));assert.ok(hp.endsWith('PU;SP0;'))});
test('minimum-region merge is stable when there are no small regions',()=>{const a=Uint8Array.from([0,0,1,1]);const r=E.mergeSmallRegions(a,2,2,1);assert.equal(r.merged,0);assert.deepEqual([...r.labels],[0,0,1,1])});

test('SVG retains vertical contour runs beginning at coordinate zero',()=>{const a=Uint8Array.from([0,1,0,1]),svg=E.buildCutSvg(a,2,2,30,40);assert.ok(svg.includes('M0 0V2'));assert.ok(svg.includes('M1 0V2'));assert.ok(svg.includes('M2 0V2'))});

test('reports isolated regions that cannot meet minimum area',()=>{const r=E.mergeSmallRegions(Uint8Array.from([0,0,0,0]),2,2,9);assert.equal(r.remainingSmall,1)});
