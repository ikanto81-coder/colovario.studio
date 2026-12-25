'use strict';
importScripts('engine.js');
self.onmessage=event=>{
 try{
  const {pixels,width,height,colorCount,minPixels}=event.data;
  const q=ColovarioEngine.quantize(new Uint8ClampedArray(pixels),width,height,colorCount,10);
  const merged=ColovarioEngine.mergeSmallRegions(q.labels,width,height,minPixels,8);
  const used=[...new Set(merged.labels)].sort((a,b)=>a-b),remap=new Uint8Array(q.palette.length);
  used.forEach((v,i)=>remap[v]=i);for(let i=0;i<merged.labels.length;i++)merged.labels[i]=remap[merged.labels[i]];
  const regions=ColovarioEngine.components(merged.labels,width,height,{pixelOrder:false}).map(r=>{const a=ColovarioEngine.interiorAnchor(r,merged.labels,width,height);return {color:r.color,area:r.area,anchorX:a.x,anchorY:a.y}});
  self.postMessage({labels:merged.labels.buffer,palette:used.map(v=>q.palette[v]),regions,mergedCount:merged.merged,remainingSmall:merged.remainingSmall,width,height},[merged.labels.buffer]);
 }catch(error){self.postMessage({error:error&&error.message?error.message:String(error)})}
};