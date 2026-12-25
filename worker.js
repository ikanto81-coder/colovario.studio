'use strict';
importScripts('engine.js');
self.onmessage=event=>{
 try{
  const {pixels,width,height,colorCount,minPixels,canvasWidthCm,canvasHeightCm,maxWidthMm,maxHeightMm,minWidthMm,minHeightMm}=event.data;
  const q=ColovarioEngine.quantize(new Uint8ClampedArray(pixels),width,height,colorCount,10);
  const beforeGeometry=ColovarioEngine.measureGeometry(q.labels,width,height);
  const smoothed=ColovarioEngine.smoothRegionBoundaries(q.labels,width,height,2);
  const afterGeometry=ColovarioEngine.measureGeometry(smoothed,width,height);
  const geometryByColor=new Map(afterGeometry.map(item=>[item.color,item]));
  const geometryQuality={maxAreaChangePct:0,maxPerimeterChangePct:0,maxBoundsShiftPx:0,componentCountDelta:0,colors:[]};
  for(const before of beforeGeometry){
   const after=geometryByColor.get(before.color);
   const areaChangePct=after?Math.abs(after.area-before.area)/Math.max(1,before.area)*100:100;
   const perimeterChangePct=after?Math.abs(after.perimeter-before.perimeter)/Math.max(1,before.perimeter)*100:100;
   const boundsShiftPx=after?Math.max(...['minX','minY','maxX','maxY'].map(key=>Math.abs(after.bounds[key]-before.bounds[key]))):Math.max(width,height);
   const componentCountDelta=after?Math.abs(after.components-before.components):before.components;
   geometryQuality.maxAreaChangePct=Math.max(geometryQuality.maxAreaChangePct,areaChangePct);
   geometryQuality.maxPerimeterChangePct=Math.max(geometryQuality.maxPerimeterChangePct,perimeterChangePct);
   geometryQuality.maxBoundsShiftPx=Math.max(geometryQuality.maxBoundsShiftPx,boundsShiftPx);
   geometryQuality.componentCountDelta+=componentCountDelta;
   geometryQuality.colors.push({color:before.color,areaChangePct,perimeterChangePct,boundsShiftPx,componentCountDelta});
  }
  const merged=ColovarioEngine.mergeSmallRegions(smoothed,width,height,minPixels,8,q.palette);
  const used=[...new Set(merged.labels)].sort((a,b)=>a-b),remap=new Uint8Array(q.palette.length);
  used.forEach((v,i)=>remap[v]=i);for(let i=0;i<merged.labels.length;i++)merged.labels[i]=remap[merged.labels[i]];
  const regionList=ColovarioEngine.components(merged.labels,width,height);
  const dimensionViolations=ColovarioEngine.validateRegionDimensions(regionList,width,height,canvasWidthCm,canvasHeightCm,maxWidthMm,maxHeightMm,minWidthMm,minHeightMm);
  const oversizedRegions=dimensionViolations.filter(region=>region.tooWide||region.tooTall),undersizedRegions=dimensionViolations.filter(region=>region.tooNarrow||region.tooShort);
  const regionIds=new Uint32Array(merged.labels.length);
  for(const region of regionList)for(let i=region.start;i<region.start+region.area;i++)regionIds[regionList.pixelOrder[i]]=region.id;
  const regions=regionList.map(r=>{const a=ColovarioEngine.interiorAnchor(r,merged.labels,width,height);return {id:r.id,color:r.color,area:r.area,bounds:r.bounds,anchorX:a.x,anchorY:a.y}});
  self.postMessage({labels:merged.labels.buffer,regionIds:regionIds.buffer,pixelOrder:regionList.pixelOrder.buffer,palette:used.map(v=>q.palette[v]),regions,oversizedRegions,undersizedRegions,mergedCount:merged.merged,remainingSmall:merged.remainingSmall,geometryQuality,width,height},[merged.labels.buffer,regionIds.buffer,regionList.pixelOrder.buffer]);
 }catch(error){self.postMessage({error:error&&error.message?error.message:String(error)})}
};