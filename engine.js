'use strict';
(function(root){
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const SRGB_TO_LINEAR=Float64Array.from({length:256},(_,i)=>{const v=i/255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)});
function rgbToLab(r,g,b){
 const R=SRGB_TO_LINEAR[Math.max(0,Math.min(255,Math.round(r)))],G=SRGB_TO_LINEAR[Math.max(0,Math.min(255,Math.round(g)))],B=SRGB_TO_LINEAR[Math.max(0,Math.min(255,Math.round(b)))];
 const x=(R*.4124564+G*.3575761+B*.1804375)/.95047,y=(R*.2126729+G*.7151522+B*.072175)/1,z=(R*.0193339+G*.119192+B*.9503041)/1.08883;
 const t=v=>v>.008856?Math.cbrt(v):7.787*v+16/116,fx=t(x),fy=t(y),fz=t(z);
 return [116*fy-16,500*(fx-fy),200*(fy-fz)];
}
function labDist(a,b){return (a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2}
function quantize(imageData,width,height,k=12,iterations=10){
 if(!imageData||!imageData.length||imageData.length!==width*height*4)throw new Error('Görsel verisi ve ölçüler eşleşmiyor.');
 const n=width*height,sampleCount=Math.min(12000,n),samples=[];
 for(let i=0;i<sampleCount;i++){const p=sampleCount===1?0:Math.round(i*(n-1)/(sampleCount-1)),j=p*4;samples.push({lab:rgbToLab(imageData[j],imageData[j+1],imageData[j+2]),rgb:[imageData[j],imageData[j+1],imageData[j+2]]})}
 k=clamp(Math.floor(k),2,48);const centers=[samples[0].lab.slice()];
 while(centers.length<Math.min(k,samples.length)){let best=null,bestD=-1;for(const s of samples){let d=Infinity;for(const c of centers)d=Math.min(d,labDist(s.lab,c));if(d>bestD){bestD=d;best=s.lab}}centers.push(best.slice())}
 for(let it=0;it<iterations;it++){const sums=centers.map(()=>[0,0,0,0]);for(let i=0;i<samples.length;i++){let bi=0,bd=Infinity;for(let c=0;c<centers.length;c++){const d=labDist(samples[i].lab,centers[c]);if(d<bd){bd=d;bi=c}}const s=sums[bi];s[0]+=samples[i].lab[0];s[1]+=samples[i].lab[1];s[2]+=samples[i].lab[2];s[3]++}for(let c=0;c<centers.length;c++)if(sums[c][3])centers[c]=sums[c].slice(0,3).map(v=>v/sums[c][3])}
 const palette=centers.map(c=>{let best=samples[0],bd=Infinity;for(const s of samples){const d=labDist(s.lab,c);if(d<bd){bd=d;best=s}}return best.rgb.slice()});
 const labels=new Uint8Array(n),used=new Uint8Array(centers.length);
 for(let p=0;p<n;p++){const j=p*4,lab=rgbToLab(imageData[j],imageData[j+1],imageData[j+2]);let bi=0,bd=Infinity;for(let c=0;c<centers.length;c++){const d=labDist(lab,centers[c]);if(d<bd){bd=d;bi=c}}labels[p]=bi;used[bi]=1}
 const remap=new Uint8Array(centers.length),compactPalette=[],paletteIndex=new Map();
 for(let c=0;c<centers.length;c++)if(used[c]){const rgb=palette[c],key=rgb.join(',');if(paletteIndex.has(key))remap[c]=paletteIndex.get(key);else{remap[c]=compactPalette.length;paletteIndex.set(key,remap[c]);compactPalette.push(rgb)}}
 for(let p=0;p<labels.length;p++)labels[p]=remap[labels[p]];
 return {labels,palette:compactPalette};
}
function components(labels,w,h,options={}){
 const n=w*h,includePixelOrder=options.pixelOrder!==false,computeAnchors=options.anchors!==false;
 const seen=new Uint8Array(n),queue=new Int32Array(n),pixelOrder=includePixelOrder?new Int32Array(n):null,distanceQueue=computeAnchors?new Int32Array(n):null,depth=computeAnchors?new Uint32Array(n):null,out=[];let cursor=0;
 for(let seed=0;seed<n;seed++){
  if(seen[seed])continue;
  const color=labels[seed];let head=0,tail=0,sx=0,sy=0,minX=w,minY=h,maxX=0,maxY=0;
  seen[seed]=1;queue[tail++]=seed;
  while(head<tail){
   const p=queue[head++],x=p%w,y=(p/w)|0;sx+=x;sy+=y;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
   if(x>0){const q=p-1;if(!seen[q]&&labels[q]===color){seen[q]=1;queue[tail++]=q}}
   if(x+1<w){const q=p+1;if(!seen[q]&&labels[q]===color){seen[q]=1;queue[tail++]=q}}
   if(y>0){const q=p-w;if(!seen[q]&&labels[q]===color){seen[q]=1;queue[tail++]=q}}
   if(y+1<h){const q=p+w;if(!seen[q]&&labels[q]===color){seen[q]=1;queue[tail++]=q}}
  }
  if(pixelOrder)pixelOrder.set(queue.subarray(0,tail),cursor);
  let anchor=queue[0],anchorDepth=0;
  if(computeAnchors){
   let distanceTail=0;
   for(let i=0;i<tail;i++){
    const p=queue[i],x=p%w,y=(p/w)|0;
    const boundary=x===0||x===w-1||y===0||y===h-1||
     (x>0&&labels[p-1]!==color)||(x+1<w&&labels[p+1]!==color)||
     (y>0&&labels[p-w]!==color)||(y+1<h&&labels[p+w]!==color);
    if(boundary){depth[p]=1;distanceQueue[distanceTail++]=p}
   }
   anchor=distanceQueue[0];anchorDepth=1;let distanceHead=0;
   while(distanceHead<distanceTail){
    const p=distanceQueue[distanceHead++],x=p%w,y=(p/w)|0,nextDepth=depth[p]+1;
    if(x>0){const q=p-1;if(labels[q]===color&&depth[q]===0){depth[q]=nextDepth;distanceQueue[distanceTail++]=q;if(nextDepth>anchorDepth){anchorDepth=nextDepth;anchor=q}}}
    if(x+1<w){const q=p+1;if(labels[q]===color&&depth[q]===0){depth[q]=nextDepth;distanceQueue[distanceTail++]=q;if(nextDepth>anchorDepth){anchorDepth=nextDepth;anchor=q}}}
    if(y>0){const q=p-w;if(labels[q]===color&&depth[q]===0){depth[q]=nextDepth;distanceQueue[distanceTail++]=q;if(nextDepth>anchorDepth){anchorDepth=nextDepth;anchor=q}}}
    if(y+1<h){const q=p+w;if(labels[q]===color&&depth[q]===0){depth[q]=nextDepth;distanceQueue[distanceTail++]=q;if(nextDepth>anchorDepth){anchorDepth=nextDepth;anchor=q}}}
   }
  }
  const cx=sx/tail,cy=sy/tail;
  out.push({id:out.length,color,start:cursor,area:tail,cx,cy,anchorX:computeAnchors?anchor%w:Math.round(cx),anchorY:computeAnchors?(anchor/w)|0:Math.round(cy),anchorDepth,bounds:{minX,minY,maxX,maxY}});
  cursor+=tail;
 }
 if(pixelOrder)out.pixelOrder=pixelOrder;return out;
}
const LOCAL_ADJ4=[10,5,18,33,132,72,160,80],LOCAL_ADJ8=[10,29,18,99,198,72,184,80];
function localComponentCount(labels,w,h,x,y,color,connectivity){
 const p=y*w+x;
 let mask=0;
 if(x>0&&y>0&&labels[p-w-1]===color)mask|=1;
 if(y>0&&labels[p-w]===color)mask|=2;
 if(x+1<w&&y>0&&labels[p-w+1]===color)mask|=4;
 if(x>0&&labels[p-1]===color)mask|=8;
 if(x+1<w&&labels[p+1]===color)mask|=16;
 if(x>0&&y+1<h&&labels[p+w-1]===color)mask|=32;
 if(y+1<h&&labels[p+w]===color)mask|=64;
 if(x+1<w&&y+1<h&&labels[p+w+1]===color)mask|=128;
 const adjacency=connectivity===8?LOCAL_ADJ8:LOCAL_ADJ4;
 let count=0;
 while(mask){
  count++;
  let frontier=mask&-mask;
  mask^=frontier;
  while(frontier){
   const bit=frontier&-frontier;
   frontier^=bit;
   const index=31-Math.clz32(bit),connected=adjacency[index]&mask;
   mask&=~connected;
   frontier|=connected;
  }
 }
 return count;
}
function smoothRegionBoundaries(labels,w,h,passes=1){
 if(!labels||labels.length!==w*h)throw new Error('Bölge verisi ve ölçüler eşleşmiyor.');
 let current=labels;
 const rounds=clamp(Math.floor(passes),0,2);
 const protectedThin=new Uint8Array(w*h);
 if(rounds>0){
  const initial=components(labels,w,h,{anchors:false,pixelOrder:true});
  // Reuse full-frame work buffers. Allocating and zeroing two image-sized arrays
  // for every component made fragmented images needlessly expensive.
  const thinGeneration=new Uint32Array(w*h),visitedGeneration=new Uint32Array(w*h),queue=new Int32Array(w*h);
  for(const region of initial){
   if(region.area<3)continue;
   const generation=region.id+1;
   let hasJunction=false;
   for(let i=region.start;i<region.start+region.area;i++){
    const p=initial.pixelOrder[i],x=p%w,y=(p/w)|0;
    const degree=(x>0&&labels[p-1]===region.color?1:0)+(x+1<w&&labels[p+1]===region.color?1:0)+
     (y>0&&labels[p-w]===region.color?1:0)+(y+1<h&&labels[p+w]===region.color?1:0);
    if(degree>=3)hasJunction=true;
    if(degree<=2)thinGeneration[p]=generation;
   }
   // An isolated thin component is protected in full. In a larger component,
   // protect only connected runs of thin pixels so ordinary filled-shape corners
   // can still be rounded while attached one-pixel branches survive.
   if(!hasJunction){
    for(let i=region.start;i<region.start+region.area;i++)protectedThin[initial.pixelOrder[i]]=1;
   }else{
    for(let i=region.start;i<region.start+region.area;i++){
     const seed=initial.pixelOrder[i];
     if(thinGeneration[seed]!==generation||visitedGeneration[seed]===generation)continue;
     let head=0,tail=0;queue[tail++]=seed;visitedGeneration[seed]=generation;
     while(head<tail){
      const p=queue[head++],x=p%w,y=(p/w)|0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
       if(dx===0&&dy===0)continue;
       const nx=x+dx,ny=y+dy;
       if(nx<0||ny<0||nx>=w||ny>=h)continue;
       const q=ny*w+nx;
       if(thinGeneration[q]===generation&&visitedGeneration[q]!==generation){visitedGeneration[q]=generation;queue[tail++]=q}
      }
     }
     if(tail>=2)for(let i=0;i<tail;i++)protectedThin[queue[i]]=1;
    }
   }
  }
 }
 const neighborOffsets=[-w-1,-w,-w+1,-1,1,w-1,w,w+1];
 const neighborValues=new Uint8Array(8),neighborCounts=new Uint8Array(8),orthogonalCounts=new Uint8Array(8);
 for(let pass=0;pass<rounds;pass++){
  const next=current.slice();
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
   const p=y*w+x,color=current[p];let uniqueCount=0;
   for(let i=0;i<8;i++){
    const value=current[p+neighborOffsets[i]];
    if(value===color)continue;
    let slot=0;while(slot<uniqueCount&&neighborValues[slot]!==value)slot++;
    if(slot===uniqueCount){neighborValues[slot]=value;neighborCounts[slot]=0;orthogonalCounts[slot]=0;uniqueCount++}
    neighborCounts[slot]++;
    if(i===1||i===3||i===4||i===6)orthogonalCounts[slot]++;
   }
   let candidate=-1,best=4;
   for(let i=0;i<uniqueCount;i++)if(neighborCounts[i]>best&&orthogonalCounts[i]>=2){candidate=neighborValues[i];best=neighborCounts[i]}
   if(candidate>=0){
    // Preserve complete one-pixel paths and loops across every smoothing pass.
    if(protectedThin[p])continue;
    // A boundary edit must not split the old region or join separate target components.
    // Use complementary 8/4 connectivity for a stable digital-topology test.
    const oldNeighbors=(current[p-w-1]===color?1:0)+(current[p-w]===color?1:0)+(current[p-w+1]===color?1:0)+(current[p-1]===color?1:0)+(current[p+1]===color?1:0)+(current[p+w-1]===color?1:0)+(current[p+w]===color?1:0)+(current[p+w+1]===color?1:0);
    if(oldNeighbors>0&&oldNeighbors<=2)continue;
    if(localComponentCount(current,w,h,x,y,color,4)>1)continue;
    if(localComponentCount(current,w,h,x,y,candidate,4)!==1)continue;
    next[p]=candidate;
   }
  }
  current=next;
 }
 return current;
}
function measureGeometry(labels,w,h){
 if(!labels||labels.length!==w*h)throw new Error('Bölge verisi ve ölçüler eşleşmiyor.');
 const regions=components(labels,w,h,{anchors:false,pixelOrder:false}),byColor=new Map();
 for(const region of regions){
  let item=byColor.get(region.color);
  if(!item){item={color:region.color,area:0,perimeter:0,components:0,bounds:{minX:w,minY:h,maxX:-1,maxY:-1}};byColor.set(region.color,item)}
  item.area+=region.area;item.components++;
  item.bounds.minX=Math.min(item.bounds.minX,region.bounds.minX);item.bounds.minY=Math.min(item.bounds.minY,region.bounds.minY);
  item.bounds.maxX=Math.max(item.bounds.maxX,region.bounds.maxX);item.bounds.maxY=Math.max(item.bounds.maxY,region.bounds.maxY);
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const p=y*w+x,item=byColor.get(labels[p]);
  if(x===0||labels[p-1]!==labels[p])item.perimeter++;
  if(x===w-1||labels[p+1]!==labels[p])item.perimeter++;
  if(y===0||labels[p-w]!==labels[p])item.perimeter++;
  if(y===h-1||labels[p+w]!==labels[p])item.perimeter++;
 }
 return [...byColor.values()].sort((a,b)=>a.color-b.color);
}
function validateRegionDimensions(regions,w,h,canvasWidthCm,canvasHeightCm,maxWidthMm=0,maxHeightMm=0,minWidthMm=0,minHeightMm=0){
 if(!Array.isArray(regions)||!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw new Error('Fiziksel bölge ölçüleri geçersiz.');
 const pxWidthMm=Number(canvasWidthCm)*10/w,pxHeightMm=Number(canvasHeightCm)*10/h;
 if(!Number.isFinite(pxWidthMm)||!Number.isFinite(pxHeightMm)||pxWidthMm<=0||pxHeightMm<=0)throw new Error('Fiziksel tuval ölçüleri geçersiz.');
 const maxW=Math.max(0,Number(maxWidthMm)||0),maxH=Math.max(0,Number(maxHeightMm)||0),minW=Math.max(0,Number(minWidthMm)||0),minH=Math.max(0,Number(minHeightMm)||0);
 if((maxW>0&&minW>maxW)||(maxH>0&&minH>maxH))throw new Error('Minimum fiziksel ölçü, maksimum ölçüden büyük olamaz.');
 return regions.map(region=>{
  const bounds=region.bounds||{minX:0,minY:0,maxX:w-1,maxY:h-1};
  const widthMm=(bounds.maxX-bounds.minX+1)*pxWidthMm,heightMm=(bounds.maxY-bounds.minY+1)*pxHeightMm;
  const tooWide=maxW>0&&widthMm>maxW,tooTall=maxH>0&&heightMm>maxH,tooNarrow=minW>0&&widthMm<minW,tooShort=minH>0&&heightMm<minH;
  return {id:region.id,widthMm,heightMm,tooWide,tooTall,tooNarrow,tooShort};
 }).filter(region=>region.tooWide||region.tooTall||region.tooNarrow||region.tooShort);
}
function mergeSmallRegions(labels,w,h,minArea,maxPasses=8,palette=null){
 const paletteLabs=Array.isArray(palette)?palette.map(rgb=>rgbToLab(rgb[0],rgb[1],rgb[2])):null;
 const threshold=Math.max(1,Number(minArea)||1),passes=clamp(Math.floor(maxPasses),0,32);
 let merged=0;
 for(let pass=0;pass<passes;pass++){
  const regions=components(labels,w,h,{anchors:false,pixelOrder:true});
  const regionAt=new Uint32Array(w*h);
  for(const region of regions)for(let i=region.start;i<region.start+region.area;i++)regionAt[regions.pixelOrder[i]]=region.id;
  const targets=new Map();
  for(const region of regions){
   if(region.area>=threshold)continue;
   const border=new Map();
   for(let i=region.start;i<region.start+region.area;i++){
    const p=regions.pixelOrder[i],x=p%w,y=(p/w)|0;
    const add=q=>{const id=regionAt[q];if(id!==region.id)border.set(id,(border.get(id)||0)+1)};
    if(x>0)add(p-1);if(x+1<w)add(p+1);if(y>0)add(p-w);if(y+1<h)add(p+w);
   }
   let target=null,bestScore=-Infinity;
   for(const [targetId,count] of border){
    const candidate=regions[targetId];
    if(!candidate)continue;
    // Small components may merge into later components only; this deterministic
    // ordering prevents two undersized neighbors from selecting each other.
    if(candidate.area<threshold&&candidate.id<region.id)continue;
    const sourceLab=paletteLabs?.[region.color],targetLab=paletteLabs?.[candidate.color];
    const distance=sourceLab&&targetLab?Math.sqrt(labDist(sourceLab,targetLab)):0;
    const score=count/(1+distance/40);
    if(score>bestScore||(score===bestScore&&(!target||candidate.id<target.id))){bestScore=score;target=candidate}
   }
   if(target)targets.set(region.id,target);
  }
  if(!targets.size)break;
  // Apply all choices against the same immutable pass snapshot. This avoids
  // stale component areas and boundary counts when neighboring regions merge.
  const next=labels.slice();
  for(const [regionId,initialTarget] of targets){
   // Resolve chains of undersized neighbors against the same snapshot so a
   // whole small-region corridor can reach its final viable color in one pass.
   let target=initialTarget;
   while(targets.has(target.id))target=targets.get(target.id);
   const region=regions[regionId];
   for(let i=region.start;i<region.start+region.area;i++)next[regions.pixelOrder[i]]=target.color;
  }
  labels.set(next);merged+=targets.size;
 }
 const finalComponents=components(labels,w,h,{anchors:false,pixelOrder:false});
 return {labels,merged,components:finalComponents,remainingSmall:finalComponents.filter(region=>region.area<threshold).length};
}
function interiorAnchor(region,labels,w,h){
 if(Number.isFinite(region.anchorX)&&Number.isFinite(region.anchorY))return {x:region.anchorX,y:region.anchorY,depth:region.anchorDepth||1};
 return {x:Math.round(region.cx||0),y:Math.round(region.cy||0),depth:0};
}
function renderTemplate(canvas,labels,w,h,palette,regions,minFont=7,lineWidthMm=.18,canvasWidthCm=40,maxScale=3,labelPositions={}){
 const scale=Math.max(1,Math.min(maxScale,Math.floor(4000/Math.max(w,h)),Math.floor(Math.sqrt(16000000/(w*h)))));canvas.width=w*scale;canvas.height=h*scale;const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 const physicalLineWidth=Number(lineWidthMm)*(w/(Math.max(1,Number(canvasWidthCm))*10));
 ctx.strokeStyle='#292929';ctx.lineWidth=Math.max(.75,(Number.isFinite(physicalLineWidth)?physicalLineWidth:0)*scale);ctx.beginPath();
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=y*w+x;if(x+1<w&&labels[p]!==labels[p+1]){ctx.moveTo((x+1)*scale,y*scale);ctx.lineTo((x+1)*scale,(y+1)*scale)}if(y+1<h&&labels[p]!==labels[p+w]){ctx.moveTo(x*scale,(y+1)*scale);ctx.lineTo((x+1)*scale,(y+1)*scale)}}ctx.stroke();
 ctx.fillStyle='#242424';ctx.textAlign='center';ctx.textBaseline='middle';
 const cells=new Map(),cellSize=32,drawnRegionIds=[];let drawnLabels=0,skippedLabels=0;
 const overlaps=box=>{const gx0=Math.floor(box.left/cellSize),gx1=Math.floor(box.right/cellSize),gy0=Math.floor(box.top/cellSize),gy1=Math.floor(box.bottom/cellSize);for(let gx=gx0;gx<=gx1;gx++)for(let gy=gy0;gy<=gy1;gy++)for(const p of cells.get(gx+','+gy)||[])if(box.left<p.right&&box.right>p.left&&box.top<p.bottom&&box.bottom>p.top)return true;return false};
 const reserve=box=>{const gx0=Math.floor(box.left/cellSize),gx1=Math.floor(box.right/cellSize),gy0=Math.floor(box.top/cellSize),gy1=Math.floor(box.bottom/cellSize);for(let gx=gx0;gx<=gx1;gx++)for(let gy=gy0;gy<=gy1;gy++){const key=gx+','+gy;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(box)}};
 const fitsRegion=(box,color)=>{
  if(box.left<0||box.top<0||box.right>canvas.width||box.bottom>canvas.height)return false;
  const minX=Math.max(0,Math.floor(box.left/scale)),maxX=Math.min(w-1,Math.ceil(box.right/scale)-1),minY=Math.max(0,Math.floor(box.top/scale)),maxY=Math.min(h-1,Math.ceil(box.bottom/scale)-1);
  for(let py=minY;py<=maxY;py++)for(let px=minX;px<=maxX;px++)if(labels[py*w+px]!==color)return false;
  return true;
 };
 for(const r of regions.slice().sort((a,b)=>b.area-a.area)){
  if(r.area<12){skippedLabels++;continue}
  const manual=labelPositions&&labelPositions[r.id],hasManual=manual&&Number.isFinite(manual.x)&&Number.isFinite(manual.y);
  const anchor=hasManual?{x:manual.x,y:manual.y}:Number.isFinite(r.anchorX)?{x:r.anchorX,y:r.anchorY}:interiorAnchor(r,labels,w,h);
  const font=clamp(Math.sqrt(r.area)*scale*.34,minFont,scale*14);if(font<minFont){skippedLabels++;continue}
  const text=String(r.color+1);ctx.font='600 '+font+'px system-ui, sans-serif';
  const textWidth=ctx.measureText?ctx.measureText(text).width:font*.65*text.length;
  const makeBox=a=>({left:(a.x+.5)*scale-textWidth/2-2,right:(a.x+.5)*scale+textWidth/2+2,top:(a.y+.5)*scale-font*.65-2,bottom:(a.y+.5)*scale+font*.65+2});
  const candidates=[anchor];
  if(!hasManual&&regions.pixelOrder&&r.area>1){
   const step=Math.max(1,Math.floor(r.area/96)),seen=new Set([anchor.x+','+anchor.y]),sampled=[];
   for(let i=Math.floor(step/2);i<r.area;i+=step){const p=regions.pixelOrder[r.start+i],point={x:p%w,y:(p/w)|0},key=point.x+','+point.y;if(!seen.has(key)){seen.add(key);sampled.push(point)}}
   sampled.sort((a,b)=>(a.x-anchor.x)**2+(a.y-anchor.y)**2-((b.x-anchor.x)**2+(b.y-anchor.y)**2));
   candidates.push(...sampled);
  }
  let placed=null;
  for(const point of candidates){const box=makeBox(point);if(!fitsRegion(box,r.color)||overlaps(box))continue;placed={point,box};break}
  if(!placed){skippedLabels++;continue}
  reserve(placed.box);drawnLabels++;drawnRegionIds.push(r.id);ctx.fillText(text,(placed.point.x+.5)*scale,(placed.point.y+.5)*scale);
 }
 return {drawnLabels,skippedLabels,drawnRegionIds};
}

function buildPrintPdf(labels,w,h,regions,canvasWidthCm,canvasHeightCm,lineWidthMm=.18,labelPositions={}){
 if(!labels||labels.length!==w*h)throw new Error('PDF için etiket verisi ve ölçüler eşleşmiyor.');
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||!Number.isFinite(Number(canvasWidthCm))||!Number.isFinite(Number(canvasHeightCm))||Number(canvasWidthCm)<=0||Number(canvasHeightCm)<=0)throw new Error('PDF fiziksel ölçüleri geçersiz.');
 if(!Number.isFinite(Number(lineWidthMm))||Number(lineWidthMm)<0)throw new Error('PDF çizgi kalınlığı geçersiz.');
 const pageW=Number(canvasWidthCm)*72/2.54,pageH=Number(canvasHeightCm)*72/2.54,px=pageW/w,py=pageH/h,renderScale=Math.max(1,Math.min(5,Math.floor(4000/Math.max(w,h)),Math.floor(Math.sqrt(16000000/(w*h))))),fmt=v=>Number(v.toFixed(3));
 const commands=['q',`0.16 0.16 0.16 RG`,`${fmt(Math.max(.1,Number(lineWidthMm)*72/25.4))} w`];
 for(let x=0;x<w-1;x++){
  let run=-1;
  for(let y=0;y<h;y++){
   const edge=labels[y*w+x]!==labels[y*w+x+1];
   if(edge&&run<0)run=y;
   if((!edge||y===h-1)&&run>=0){const end=edge&&y===h-1?y:y-1,xp=fmt((x+1)*px),bottom=fmt((h-end-1)*py),top=fmt((h-run)*py);commands.push(`${xp} ${bottom} m ${xp} ${top} l`);run=-1}
  }
 }
 for(let y=0;y<h-1;y++){
  let run=-1;
  for(let x=0;x<w;x++){
   const edge=labels[y*w+x]!==labels[(y+1)*w+x];
   if(edge&&run<0)run=x;
   if((!edge||x===w-1)&&run>=0){const end=edge&&x===w-1?x:x-1,yp=fmt((h-y-1)*py),left=fmt(run*px),right=fmt((end+1)*px);commands.push(`${left} ${yp} m ${right} ${yp} l`);run=-1}
  }
 }
 commands.push('S');
 const placed=[];
 for(const r of regions.slice().sort((a,b)=>b.area-a.area)){
  if(r.area<12)continue;
  const manual=labelPositions&&labelPositions[r.id],hasManual=manual&&Number.isFinite(manual.x)&&Number.isFinite(manual.y);
  const anchor=hasManual?{x:manual.x,y:manual.y}:{x:r.anchorX,y:r.anchorY};
  if(!Number.isFinite(anchor.x)||!Number.isFinite(anchor.y))continue;
  const number=String(r.color+1),minFont=7*Math.min(px,py)/renderScale,maxFont=14*Math.min(px,py),font=clamp(Math.sqrt(r.area)*Math.min(px,py)*.34,minFont,maxFont),textWidth=font*.62*number.length;
  const makeBox=point=>{const cx=(point.x+.5)*px,cy=pageH-(point.y+.5)*py;return {cx,cy,box:{left:cx-textWidth/2-1,right:cx+textWidth/2+1,bottom:cy-font*.65-1,top:cy+font*.65+1}}};
  const candidates=[anchor];
  if(!hasManual&&regions.pixelOrder){
   const step=Math.max(1,Math.floor(r.area/96)),seen=new Set([anchor.x+','+anchor.y]),sampled=[];
   for(let i=Math.floor(step/2);i<r.area;i+=step){const p=regions.pixelOrder[r.start+i],point={x:p%w,y:(p/w)|0},key=point.x+','+point.y;if(!seen.has(key)){seen.add(key);sampled.push(point)}}
   sampled.sort((a,b)=>(a.x-anchor.x)**2+(a.y-anchor.y)**2-((b.x-anchor.x)**2+(b.y-anchor.y)**2));
   candidates.push(...sampled);
  }
  let chosen=null;
  for(const point of candidates){
   const {cx,cy,box}=makeBox(point);
   if(box.left<0||box.bottom<0||box.right>pageW||box.top>pageH)continue;
   const minX=Math.max(0,Math.floor(box.left/px)),maxX=Math.min(w-1,Math.ceil(box.right/px)-1),minY=Math.max(0,Math.floor(h-box.top/py)),maxY=Math.min(h-1,Math.ceil(h-box.bottom/py)-1);
   let inside=true;for(let y=minY;y<=maxY&&inside;y++)for(let x=minX;x<=maxX;x++)if(labels[y*w+x]!==r.color){inside=false;break}
   if(!inside||placed.some(p=>box.left<p.right&&box.right>p.left&&box.bottom<p.top&&box.top>p.bottom))continue;
   chosen={cx,cy,box};break;
  }
  if(!chosen)continue;
  placed.push(chosen.box);
  commands.push(`BT /F1 ${fmt(font)} Tf 1 0 0 1 ${fmt(chosen.cx-textWidth/2)} ${fmt(chosen.cy-font*.35)} Tm (${number}) Tj ET`);
 }
 commands.push('Q');
 const stream=commands.join('\n'),objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(pageW)} ${fmt(pageH)}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>`,
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
 ];
 let pdf='%PDF-1.4\n%ColovarioStudio\n',offsets=[0];
 for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`}
 const xref=pdf.length;pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
 for(let i=1;i<offsets.length;i++)pdf+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';
 pdf+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
 return new TextEncoder().encode(pdf);
}
const api={rgbToLab,quantize,components,smoothRegionBoundaries,measureGeometry,validateRegionDimensions,mergeSmallRegions,interiorAnchor,renderTemplate,buildPrintPdf};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.ColovarioEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this);
