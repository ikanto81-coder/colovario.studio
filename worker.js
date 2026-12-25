'use strict';
importScripts('engine.js');
self.onmessage=event=>{
 try{
  const {pixels,width,height,colorCount,minPixels,canvasWidthCm,canvasHeightCm,maxWidthMm,maxHeightMm}=event.data;
  const q=ColovarioEngine.quantize(new Uint8ClampedArray(pixels),width,height,colorCount,10);
  const smoothed=ColovarioEngine.smoothRegionBoundaries(q.labels,width,height,2);
  const merged=ColovarioEngine.mergeSmallRegions(smoothed,width,height,minPixels,8,q.palette);
  const used=[...new Set(merged.labels)].sort((a,b)=>a-b),remap=new Uint8Array(q.palette.length);
  used.forEach((v,i)=>remap[v]=i);for(let i=0;i<merged.labels.length;i++)merged.labels[i]=remap[merged.labels[i]];
  const regionList=ColovarioEngine.components(merged.labels,width,height);
  const oversizedRegions=ColovarioEngine.validateRegionDimensions(regionList,width,height,canvasWidthCm,canvasHeightCm,maxWidthMm,maxHeightMm);
  const regionIds=new Uint32Array(merged.labels.length);
  for(const region of regionList)for(let i=region.start;i<region.start+region.area;i++)regionIds[regionList.pixelOrder[i]]=region.id;
  const regions=regionList.map(r=>{const a=ColovarioEngine.interiorAnchor(r,merged.labels,width,height);return {id:r.id,color:r.color,area:r.area,bounds:r.bounds,anchorX:a.x,anchorY:a.y}});
  self.postMessage({labels:merged.labels.buffer,regionIds:regionIds.buffer,palette:used.map(v=>q.palette[v]),regions,oversizedRegions,mergedCount:merged.merged,remainingSmall:merged.remainingSmall,width,height},[merged.labels.buffer,regionIds.buffer]);
 }catch(error){self.postMessage({error:error&&error.message?error.message:String(error)})}
};