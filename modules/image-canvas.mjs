export function prepareCanvas(source,ratio,mode,cmW,cmH,focalX=.5,focalY=.5,zoom=1){
 const maxPixels=600000,maxSide=1000;let a=cmW,b=cmH;while(b){const t=a%b;a=b;b=t}const unitW=cmW/a,unitH=cmH/a;
 const factor=Math.max(1,Math.floor(Math.min(maxSide/unitW,maxSide/unitH,Math.sqrt(maxPixels/(unitW*unitH))))),w=unitW*factor,h=unitH*factor;
 const out=document.createElement('canvas');out.width=w;out.height=h;const ctx=out.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
 const sw=source.width,sh=source.height,sourceRatio=sw/sh;
 if(mode==='cover'){
  let cw=sw,ch=sh;if(sourceRatio>ratio)cw=sh*ratio;else ch=sw/ratio;
  const z=Math.max(1,Math.min(2,Number(zoom)||1));cw/=z;ch/=z;
  const fx=Math.max(0,Math.min(1,Number(focalX))),fy=Math.max(0,Math.min(1,Number(focalY)));
  const sx=(sw-cw)*fx,sy=(sh-ch)*fy;ctx.drawImage(source,sx,sy,cw,ch,0,0,w,h);
 }else{const scale=Math.min(w/sw,h/sh),dw=sw*scale,dh=sh*scale;ctx.drawImage(source,(w-dw)/2,(h-dh)/2,dw,dh)}
 return out;
}

export function downloadBlob(name,blob){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1500);
}
export function rgbToHex(c){return '#'+c.map(v=>Number(v).toString(16).padStart(2,'0')).join('')}
export function canvasPoint(canvas,e,width,height){
 const r=canvas.getBoundingClientRect();
 return {x:Math.max(0,Math.min(width-1,Math.floor((e.clientX-r.left)*width/r.width))),y:Math.max(0,Math.min(height-1,Math.floor((e.clientY-r.top)*height/r.height)))};
}
export function bytesToBase64(bytes){let binary='';for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));return btoa(binary)}
