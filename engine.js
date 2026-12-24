'use strict';
(function(root){
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function rgbToLab(r,g,b){
 const f=v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)};
 let R=f(r),G=f(g),B=f(b),x=(R*.4124564+G*.3575761+B*.1804375)/.95047,y=(R*.2126729+G*.7151522+B*.072175)/1,z=(R*.0193339+G*.119192+B*.9503041)/1.08883;
 const t=v=>v>.008856?Math.cbrt(v):7.787*v+16/116,fx=t(x),fy=t(y),fz=t(z);
 return [116*fy-16,500*(fx-fy),200*(fy-fz)];
}
function labDist(a,b){return (a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2}
function quantize(imageData,width,height,k=12,iterations=10){
 if(!imageData||!imageData.length||imageData.length!==width*height*4)throw new Error('Görsel verisi ve ölçüler eşleşmiyor.');
 const n=width*height,sampleStep=Math.max(1,Math.ceil(n/12000)),samples=[];
 for(let p=0;p<n;p+=sampleStep){const j=p*4;samples.push({lab:rgbToLab(imageData[j],imageData[j+1],imageData[j+2]),rgb:[imageData[j],imageData[j+1],imageData[j+2]]})}
 k=clamp(Math.floor(k),2,48);const centers=[samples[0].lab.slice()];
 while(centers.length<Math.min(k,samples.length)){let best=null,bestD=-1;for(const s of samples){let d=Infinity;for(const c of centers)d=Math.min(d,labDist(s.lab,c));if(d>bestD){bestD=d;best=s.lab}}centers.push(best.slice())}
 let assignments=new Uint8Array(samples.length);
 for(let it=0;it<iterations;it++){const sums=centers.map(()=>[0,0,0,0]);for(let i=0;i<samples.length;i++){let bi=0,bd=Infinity;for(let c=0;c<centers.length;c++){const d=labDist(samples[i].lab,centers[c]);if(d<bd){bd=d;bi=c}}assignments[i]=bi;const s=sums[bi];s[0]+=samples[i].lab[0];s[1]+=samples[i].lab[1];s[2]+=samples[i].lab[2];s[3]++}for(let c=0;c<centers.length;c++)if(sums[c][3])centers[c]=sums[c].slice(0,3).map(v=>v/sums[c][3])}
 const palette=centers.map(c=>{let best=samples[0],bd=Infinity;for(const s of samples){const d=labDist(s.lab,c);if(d<bd){bd=d;best=s}}return best.rgb.slice()});
 const labels=new Uint8Array(n);for(let p=0;p<n;p++){const j=p*4,lab=rgbToLab(imageData[j],imageData[j+1],imageData[j+2]);let bi=0,bd=Infinity;for(let c=0;c<centers.length;c++){const d=labDist(lab,centers[c]);if(d<bd){bd=d;bi=c}}labels[p]=bi}
 return {labels,palette};
}
function components(labels,w,h){
 const n=w*h,seen=new Uint8Array(n),queue=new Int32Array(n),pixelOrder=new Int32Array(n),out=[];let cursor=0;
 for(let seed=0;seed<n;seed++){
  if(seen[seed])continue;
  const color=labels[seed];let head=0,tail=0,sx=0,sy=0,minX=w,minY=h,maxX=0,maxY=0;
  seen[seed]=1;queue[tail++]=seed;
  while(head<tail){
   const p=queue[head++],x=p%w,y=(p/w)|0;sx+=x;sy+=y;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
   const ns=[x>0?p-1:-1,x+1<w?p+1:-1,y>0?p-w:-1,y+1<h?p+w:-1];
   for(const q of ns)if(q>=0&&!seen[q]&&labels[q]===color){seen[q]=1;queue[tail++]=q}
  }
  pixelOrder.set(queue.subarray(0,tail),cursor);
  const cx=sx/tail,cy=sy/tail;let anchor=queue[0],best=Infinity;
  for(let i=0;i<tail;i++){const p=queue[i],x=p%w,y=(p/w)|0,d=(x-cx)**2+(y-cy)**2;if(d<best){best=d;anchor=p}}
  out.push({id:out.length,color,start:cursor,area:tail,cx,cy,anchorX:anchor%w,anchorY:(anchor/w)|0,bounds:{minX,minY,maxX,maxY}});
  cursor+=tail;
 }
 out.pixelOrder=pixelOrder;return out;
}
function mergeSmallRegions(labels,w,h,minArea,maxPasses=8){
 let merged=0;
 for(let pass=0;pass<maxPasses;pass++){
  let changed=false;const regions=components(labels,w,h),order=regions.pixelOrder;regions.sort((a,b)=>a.area-b.area);
  for(const region of regions){
   if(region.area>=minArea)continue;
   const border=new Map();
   for(let i=region.start;i<region.start+region.area;i++){const p=order[i],x=p%w,y=(p/w)|0;for(const q of [x>0?p-1:-1,x+1<w?p+1:-1,y>0?p-w:-1,y+1<h?p+w:-1])if(q>=0&&labels[q]!==region.color){const c=labels[q];border.set(c,(border.get(c)||0)+1)}}
   if(!border.size)continue;
   let target=-1,best=-1;for(const [c,count] of border)if(count>best){best=count;target=c}
   if(target>=0){for(let i=region.start;i<region.start+region.area;i++)labels[order[i]]=target;merged++;changed=true}
  }
  if(!changed)break;
 }
 const finalComponents=components(labels,w,h);
 return {labels,merged,components:finalComponents,remainingSmall:finalComponents.filter(region=>region.area<minArea).length};
}
function interiorAnchor(region,labels,w,h){
 if(Number.isFinite(region.anchorX)&&Number.isFinite(region.anchorY))return {x:region.anchorX,y:region.anchorY,depth:0};
 return {x:Math.round(region.cx||0),y:Math.round(region.cy||0),depth:0};
}
function buildCutSvg(labels,w,h,cmW,cmH,strokeMm=.18){
 if(!labels||labels.length!==w*h)throw new Error('Geometri için geçersiz etiket matrisi.');
 cmW=Number(cmW);cmH=Number(cmH);if(!(cmW>0&&cmH>0))throw new Error('Tuval ölçüleri pozitif olmalı.');
 const seg=[];let run=null;
 // Horizontal grid edges; coalesce adjacent segments into single paths.
 for(let y=0;y<=h;y++){run=null;for(let x=0;x<w;x++){const edge=y===0||y===h||labels[(y-1)*w+x]!==labels[y*w+x];if(edge){if(run===null)run=x}else if(run!==null){seg.push('M'+run+' '+y+'H'+x);run=null}}if(run!==null)seg.push('M'+run+' '+y+'H'+w)}
 // Vertical grid edges.
 for(let x=0;x<=w;x++){run=null;for(let y=0;y<h;y++){const edge=x===0||x===w||labels[y*w+x-1]!==labels[y*w+x];if(edge){if(run===null)run=y}else if(run!==null){seg.push('M'+x+' '+run+'V'+y);run=null}}if(run!==null)seg.push('M'+x+' '+run+'V'+h)}
 const strokePx=clamp(strokeMm*w/(cmW*10),.01,2);
 return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="'+cmW+'cm" height="'+cmH+'cm" viewBox="0 0 '+w+' '+h+'"><title>Colovario Studio — cut lines</title><desc>Vector boundaries generated from the numbered region map. Verify kerf and machine calibration before cutting.</desc><path d="'+seg.join(' ')+'" fill="none" stroke="#000" stroke-width="'+strokePx.toFixed(4)+'" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function renderTemplate(canvas,labels,w,h,palette,regions,minFont=7){
 const scale=Math.max(1,Math.min(3,Math.floor(1600/Math.max(w,h))));canvas.width=w*scale;canvas.height=h*scale;const ctx=canvas.getContext('2d',{alpha:false});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.strokeStyle='#292929';ctx.lineWidth=Math.max(1,scale*.55);ctx.beginPath();
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=y*w+x;if(x+1<w&&labels[p]!==labels[p+1]){ctx.moveTo((x+1)*scale,y*scale);ctx.lineTo((x+1)*scale,(y+1)*scale)}if(y+1<h&&labels[p]!==labels[p+w]){ctx.moveTo(x*scale,(y+1)*scale);ctx.lineTo((x+1)*scale,(y+1)*scale)}}ctx.stroke();
 ctx.fillStyle='#242424';ctx.textAlign='center';ctx.textBaseline='middle';
 const cells=new Map(),cellSize=32;let drawnLabels=0,skippedLabels=0;
 for(const r of regions.slice().sort((a,b)=>b.area-a.area)){
  if(r.area<12){skippedLabels++;continue}
  const a=Number.isFinite(r.anchorX)?{x:r.anchorX,y:r.anchorY}:interiorAnchor(r,labels,w,h);
  const font=clamp(Math.sqrt(r.area)*scale*.34,minFont,scale*14);if(font<minFont){skippedLabels++;continue}
  const text=String(r.color+1);ctx.font='600 '+font+'px system-ui, sans-serif';
  const textWidth=ctx.measureText?ctx.measureText(text).width:font*.65*text.length;
  const box={left:(a.x+.5)*scale-textWidth/2-2,right:(a.x+.5)*scale+textWidth/2+2,top:(a.y+.5)*scale-font*.65-2,bottom:(a.y+.5)*scale+font*.65+2};
  if(box.left<0||box.top<0||box.right>canvas.width||box.bottom>canvas.height){skippedLabels++;continue}
  let overlap=false;const gx0=Math.floor(box.left/cellSize),gx1=Math.floor(box.right/cellSize),gy0=Math.floor(box.top/cellSize),gy1=Math.floor(box.bottom/cellSize);
  for(let gx=gx0;gx<=gx1&&!overlap;gx++)for(let gy=gy0;gy<=gy1&&!overlap;gy++)for(const p of cells.get(gx+','+gy)||[])if(box.left<p.right&&box.right>p.left&&box.top<p.bottom&&box.bottom>p.top){overlap=true;break}
  if(overlap){skippedLabels++;continue}
  for(let gx=gx0;gx<=gx1;gx++)for(let gy=gy0;gy<=gy1;gy++){const key=gx+','+gy;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(box)}
  drawnLabels++;ctx.fillText(text,(a.x+.5)*scale,(a.y+.5)*scale);
 }
 return {drawnLabels,skippedLabels};
}

function buildHpgl(labels,w,h,cmW,cmH,unitsPerMm=40){
 if(!labels||labels.length!==w*h)throw new Error('Geometri için geçersiz etiket matrisi.');
 cmW=Number(cmW);cmH=Number(cmH);if(!(cmW>0&&cmH>0))throw new Error('Tuval ölçüleri pozitif olmalı.');
 const sx=cmW*10*unitsPerMm/w,sy=cmH*10*unitsPerMm/h,cmd=['IN;','SP1;','PA;'];
 const point=(x,y)=>Math.round(x*sx)+','+Math.round((h-y)*sy);
 for(let y=0;y<=h;y++){let start=null;for(let x=0;x<w;x++){const edge=y===0||y===h||labels[(y-1)*w+x]!==labels[y*w+x];if(edge){if(start===null)start=x}else if(start!==null){cmd.push('PU'+point(start,y)+';PD'+point(x,y)+';');start=null}}if(start!==null)cmd.push('PU'+point(start,y)+';PD'+point(w,y)+';')}
 for(let x=0;x<=w;x++){let start=null;for(let y=0;y<h;y++){const edge=x===0||x===w||labels[y*w+x-1]!==labels[y*w+x];if(edge){if(start===null)start=y}else if(start!==null){cmd.push('PU'+point(x,start)+';PD'+point(x,y)+';');start=null}}if(start!==null)cmd.push('PU'+point(x,start)+';PD'+point(x,h)+';')}
 cmd.push('PU;SP0;');return cmd.join('');
}

const api={rgbToLab,quantize,components,mergeSmallRegions,interiorAnchor,buildCutSvg,buildHpgl,renderTemplate};
if(typeof module!=='undefined'&&module.exports)module.exports=api;root.ColovarioEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this);
