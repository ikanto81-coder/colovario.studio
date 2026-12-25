'use strict';
(()=>{
const $=id=>document.getElementById(id),state={source:null,width:0,height:0,labels:null,regionIds:null,palette:[],regions:[],processed:false,selectedRegion:null,selectedPaletteColor:0,paintMode:false,painting:false,undoStack:[]};let activeWorker=null,loadSequence=0;
function cancelWorker(){if(activeWorker){activeWorker.terminate();activeWorker=null;setBusy(false)}}
const setMessage=(text,type='')=>{$('message').textContent=text;$('message').className='notice'+(type?' '+type:'')};
const dims=()=> $('canvasSize').value.split('x').map(Number);
function setBusy(on){$('generate').disabled=on;$('generate').textContent=on?'İşleniyor…':'Şablon oluştur'}
async function loadFile(file){
 if(!file)return;const sequence=++loadSequence;cancelWorker();if(!/^image\/(jpeg|png|webp)$/.test(file.type)){setMessage('Desteklenmeyen dosya biçimi. JPG, PNG veya WebP seçin.','error');return}
 if(file.size>20*1024*1024){setMessage('Dosya 20 MB sınırını aşıyor.','error');return}
 try{const bitmap=await createImageBitmap(file);if(sequence!==loadSequence){bitmap.close();return}const maxPixels=600000,maxSide=1200,scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height),Math.sqrt(maxPixels/(bitmap.width*bitmap.height)));const w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale)),c=document.createElement('canvas');c.width=w;c.height=h;const cx=c.getContext('2d',{willReadFrequently:true});cx.fillStyle='#fff';cx.fillRect(0,0,w,h);cx.drawImage(bitmap,0,0,w,h);bitmap.close();state.source=c;state.width=w;state.height=h;state.processed=false;state.labels=null;state.regionIds=null;state.undoStack=[];$('regionEditor').hidden=true;$('palette').innerHTML='<span class="hint">Şablon oluşturulduğunda renkler burada listelenir.</span>';$('summary').textContent='';$('imageInfo').textContent=w+' × '+h+' px';$('preview').hidden=true;$('empty').hidden=false;$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;setMessage('Görsel hazır. Şablon ayarlarını seçip oluşturabilirsiniz.','success')}
 catch(e){setMessage('Görsel açılamadı: '+e.message,'error')}
}
$('imageFile').addEventListener('change',e=>loadFile(e.target.files[0]));
$('uploadArea').addEventListener('dragover',e=>{e.preventDefault();$('uploadArea').classList.add('dragging')});
$('uploadArea').addEventListener('dragleave',()=>$('uploadArea').classList.remove('dragging'));
$('uploadArea').addEventListener('drop',e=>{e.preventDefault();$('uploadArea').classList.remove('dragging');loadFile(e.dataTransfer.files[0])});
$('colorCount').addEventListener('input',e=>$('colorValue').value=e.target.value);
$('minArea').addEventListener('input',e=>$('areaValue').value=e.target.value+' mm²');
function demo(){loadSequence++;cancelWorker();const c=document.createElement('canvas');c.width=640;c.height=480;const x=c.getContext('2d');const g=x.createLinearGradient(0,0,0,480);g.addColorStop(0,'#9bc9dc');g.addColorStop(.58,'#f0d1a0');g.addColorStop(1,'#3d7547');x.fillStyle=g;x.fillRect(0,0,640,480);x.fillStyle='#e8a64a';x.beginPath();x.arc(505,95,43,0,Math.PI*2);x.fill();x.fillStyle='#587c92';x.beginPath();x.moveTo(0,340);x.lineTo(175,155);x.lineTo(350,340);x.closePath();x.fill();x.fillStyle='#3c5f76';x.beginPath();x.moveTo(210,350);x.lineTo(430,180);x.lineTo(640,350);x.closePath();x.fill();x.fillStyle='#326d3e';for(let i=0;i<16;i++){x.beginPath();x.arc(i*44,435+(i%3)*7,30,0,Math.PI*2);x.fill()}state.source=c;state.width=640;state.height=480;state.processed=false;state.labels=null;state.regionIds=null;state.undoStack=[];$('regionEditor').hidden=true;$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;$('palette').innerHTML='<span class="hint">Şablon oluşturulduğunda renkler burada listelenir.</span>';$('summary').textContent='';$('imageInfo').textContent='640 × 480 px · demo';$('preview').hidden=true;$('empty').hidden=false;setMessage('Örnek görsel hazır. Şablon oluşturabilirsiniz.','success')}
$('demo').addEventListener('click',demo);
$('reset').addEventListener('click',()=>{loadSequence++;cancelWorker();state.source=null;state.labels=null;state.regionIds=null;state.processed=false;state.undoStack=[];state.selectedRegion=null;state.paintMode=false;state.painting=false;$('preview').style.cursor='default';$('imageFile').value='';$('imageInfo').textContent='Henüz görsel seçilmedi';$('preview').hidden=true;$('empty').hidden=false;$('palette').innerHTML='<span class="hint">Şablon oluşturulduğunda renkler burada listelenir.</span>';$('summary').textContent='';$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;$('regionEditor').hidden=true;setMessage('Çalışma alanı sıfırlandı.')});
function rgbHex(c){return '#'+c.map(v=>Number(v).toString(16).padStart(2,'0')).join('')}
function renderPalette(){$('palette').innerHTML=state.palette.map((c,i)=>'<div class="swatch"><button type="button" class="swatch-select'+(i===state.selectedPaletteColor?' selected':'')+'" data-select-color="'+i+'"><canvas class="swatch-color" width="48" height="32" aria-hidden="true"></canvas><strong>'+(i+1)+'</strong></button><input type="color" class="swatch-edit" data-edit-color="'+i+'" value="'+rgbHex(c)+'" aria-label="Renk '+(i+1)+' rengini düzenle"></div>').join('');$('palette').querySelectorAll('canvas[data-color],canvas.swatch-color').forEach(canvas=>{const button=canvas.closest('[data-select-color]'),c=state.palette[Number(button.dataset.selectColor)],ctx=canvas.getContext('2d');ctx.fillStyle='rgb('+c.join(',')+')';ctx.fillRect(0,0,48,32)})}
function prepareCanvas(source,ratio,mode,focalX=.5,focalY=.5,zoom=1){
 const maxPixels=600000,maxSide=1000,[cmW,cmH]=dims();let a=cmW,b=cmH;while(b){const t=a%b;a=b;b=t}const unitW=cmW/a,unitH=cmH/a;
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
function saveUndo(){
 if(!state.labels)return;
 state.undoStack.push({labels:state.labels.slice(),palette:state.palette.map(c=>c.slice())});
 if(state.undoStack.length>20)state.undoStack.shift();
 $('undo').disabled=false;
}
function compactPalette(){
 const used=[...new Set(state.labels)].sort((a,b)=>a-b),remap=new Uint8Array(state.palette.length);
 const palette=used.map((oldIndex,index)=>{remap[oldIndex]=index;return state.palette[oldIndex]});
 for(let i=0;i<state.labels.length;i++)state.labels[i]=remap[state.labels[i]];
 state.palette=palette;
 state.selectedPaletteColor=Math.min(state.selectedPaletteColor,Math.max(0,palette.length-1));
}
function rebuildRegionIndex(){
 const list=ColovarioEngine.components(state.labels,state.width,state.height);
 const ids=new Uint32Array(state.labels.length);
 for(const region of list)for(let i=region.start;i<region.start+region.area;i++)ids[list.pixelOrder[i]]=region.id;
 state.regionIds=ids;
 state.regions=list.map(r=>({id:r.id,color:r.color,area:r.area,anchorX:r.anchorX,anchorY:r.anchorY}));
 state.selectedRegion=null;
}
function renderEditor(){
 $('regionEditor').hidden=!state.processed;
 $('paintColor').innerHTML=state.palette.map((c,i)=>'<option value="'+i+'"'+(i===state.selectedPaletteColor?' selected':'')+'>Renk '+(i+1)+'</option>').join('');
 const current=state.selectedRegion;
 $('mergeTarget').innerHTML=state.palette.map((c,i)=>'<option value="'+i+'"'+(current&&i!==current.color?'':' disabled')+'>Renk '+(i+1)+'</option>').join('');
 if(current){$('selectionInfo').textContent='Bölge '+(current.id+1)+' · Renk '+(current.color+1)+' · '+current.area+' piksel';$('mergeRegion').disabled=state.palette.length<2}
 else{$('selectionInfo').textContent='Düzenlemek için önizlemede bir bölgeye dokunun.';$('mergeRegion').disabled=true}
 $('paintMode').textContent=state.paintMode?'Fırça modu açık':'Fırça modu kapalı';
 $('paintMode').classList.toggle('active',state.paintMode);
 $('undo').disabled=!state.undoStack.length;
}
function renderCurrentTemplate(){
 const [canvasWidthCm]=dims();
 const renderStats=ColovarioEngine.renderTemplate($('preview'),state.labels,state.width,state.height,state.palette,state.regions,7,Number($('lineWidth').value),canvasWidthCm);
 $('preview').hidden=false;$('empty').hidden=true;state.processed=true;$('downloadPng').disabled=false;$('downloadHighRes').disabled=false;$('downloadPdf').disabled=false;
 renderPalette();renderEditor();
 $('imageInfo').textContent=state.width+' × '+state.height+' px · düzenlenebilir şablon';
 $('summary').textContent=state.regions.length+' bağlantılı bölge · '+state.palette.length+' renk · '+renderStats.skippedLabels+' numara gösterilemedi';
 if(renderStats.skippedLabels)setMessage('Bazı bölgeler için numara yerleşimi güvenli bulunmadığından atlandı.','warning');
 else setMessage('Şablon güncellendi.','success');
}
function finishGeneration(data){
 if(data.error)throw new Error(data.error);
 state.labels=new Uint8Array(data.labels);state.regionIds=new Uint32Array(data.regionIds);
 state.palette=data.palette;state.regions=data.regions;state.width=data.width;state.height=data.height;
 state.undoStack=[];renderCurrentTemplate();
}
async function generate(){
 if(!state.source){setMessage('Önce fotoğraf yükleyin veya örnek görseli seçin.','error');return}
 setBusy(true);setMessage('Görsel tuval oranına uyarlanıyor; renk ve bölge analizi arka planda çalışacak…');
 try{
  const [cmW,cmH]=dims(),working=prepareCanvas(state.source,cmW/cmH,$('fitMode').value,Number($('cropX').value)/100,Number($('cropY').value)/100,Number($('zoom').value)/100);
  const pixels=working.getContext('2d',{willReadFrequently:true}).getImageData(0,0,working.width,working.height).data;
  const minMm=Number($('minArea').value),minPixels=Math.max(1,minMm*(working.width/(cmW*10))*(working.height/(cmH*10)));
  if(activeWorker)activeWorker.terminate();
  const worker=new Worker('worker.js');activeWorker=worker;
  worker.onmessage=e=>{try{finishGeneration(e.data)}catch(err){console.error(err);setMessage('İşlem hatası: '+err.message,'error')}finally{worker.terminate();if(activeWorker===worker)activeWorker=null;setBusy(false)}};
  worker.onerror=e=>{console.error(e);worker.terminate();if(activeWorker===worker)activeWorker=null;setMessage('Arka plan işçisi hata verdi. Sayfayı yenileyip tekrar deneyin.','error');setBusy(false)};
  worker.postMessage({pixels:pixels.buffer,width:working.width,height:working.height,colorCount:Number($('colorCount').value),minPixels},[pixels.buffer]);
 }catch(e){console.error(e);setMessage('İşlem başlatılamadı: '+e.message,'error');setBusy(false)}
}
$('generate').addEventListener('click',generate);
['canvasSize','fitMode','colorCount','minArea','lineWidth','cropX','cropY','zoom'].forEach(id=>$(id).addEventListener('change',()=>{if(activeWorker){cancelWorker();setMessage('Ayarlar değişti; işlem iptal edildi. Yeniden oluşturun.')}if(state.processed){state.processed=false;$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;setMessage('Ayar değişti. Yeni ayarlarla şablonu yeniden oluşturun.')}}));

function download(name,blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
$('downloadPng').addEventListener('click',()=>{if(!state.processed)return;$('preview').toBlob(b=>{if(b)download('colovario-numbered-template.png',b)},'image/png')});
$('downloadHighRes').addEventListener('click',()=>{if(!state.processed)return;const [cmW]=dims(),canvas=document.createElement('canvas');ColovarioEngine.renderTemplate(canvas,state.labels,state.width,state.height,state.palette,state.regions,7,Number($('lineWidth').value),cmW,5);canvas.toBlob(b=>{if(b)download('colovario-high-resolution-template.png',b)},'image/png')});
$('downloadPdf').addEventListener('click',()=>{if(!state.processed)return;const [cmW,cmH]=dims(),bytes=ColovarioEngine.buildPrintPdf(state.labels,state.width,state.height,state.regions,cmW,cmH,Number($('lineWidth').value));download('colovario-print-template.pdf',new Blob([bytes],{type:'application/pdf'}))});
let apiToken=sessionStorage.getItem('colovario-api-token')||'';async function api(path,options={}){const request=()=>fetch(path,{...options,headers:{'content-type':'application/json',...(apiToken?{authorization:'Bearer '+apiToken}:{}),...(options.headers||{})}});let r=await request();if(r.status===401){const value=prompt('Sunucu API erişim anahtarını girin:');if(!value)throw new Error('API erişimi iptal edildi.');apiToken=value;sessionStorage.setItem('colovario-api-token',value);r=await request()}if(!r.ok)throw new Error('API '+r.status);return r.json()}
$('saveProject').addEventListener('click',async()=>{const title=prompt('Proje adı?','Colovario çalışmam');if(!title)return;const settings={canvasSize:$('canvasSize').value,colorCount:Number($('colorCount').value),minAreaMm2:Number($('minArea').value),lineWidth:Number($('lineWidth').value),imageWidth:state.width,imageHeight:state.height};try{const r=await api('/api/projects',{method:'POST',body:JSON.stringify({title,settings})});setMessage('Proje sunucuya kaydedildi: '+r.item.title,'success');await loadProjects()}catch(e){setMessage('Proje kaydedilemedi. Node sunucusunu çalıştırın; statik hosting üzerinde API mevcut değildir.','error')}});
async function loadProjects(){try{const r=await api('/api/projects');$('projects').innerHTML=r.items.length?r.items.map(p=>'<div class="project-item"><span>'+escapeHtml(p.title)+'</span><span><button type="button" data-project="'+p.id+'">Yükle</button> <button type="button" data-delete="'+p.id+'" aria-label="Projeyi sil">Sil</button></span></div>').join(''):'<span class="hint">Henüz kayıtlı proje yok.</span>';setMessage(r.count+' kayıtlı proje bulundu.','success')}catch(e){$('projects').innerHTML='<span class="hint">Proje API bağlantısı yok. Node sunucusu ile çalıştırıldığında kayıt ve listeleme açılır.</span>'}}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('projects').addEventListener('click',async e=>{const remove=e.target.closest('[data-delete]');if(remove){try{await api('/api/projects/'+remove.dataset.delete,{method:'DELETE'});await loadProjects()}catch(err){setMessage('Proje silinemedi: '+err.message,'error')}return}const b=e.target.closest('[data-project]');if(!b)return;try{const r=await api('/api/projects/'+b.dataset.project);const s=r.item.settings;$('canvasSize').value=s.canvasSize||'40x50';$('colorCount').value=s.colorCount||12;$('colorValue').value=$('colorCount').value;$('minArea').value=s.minAreaMm2||3;$('areaValue').value=$('minArea').value+' mm²';$('lineWidth').value=s.lineWidth||.18;state.processed=false;$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;setMessage('Proje ayarları yüklendi. Görseli yükleyip şablonu yeniden oluşturun.','success')}catch(err){setMessage('Proje yüklenemedi: '+err.message,'error')}});
$('palette').addEventListener('click',e=>{const b=e.target.closest('[data-select-color]');if(!b)return;state.selectedPaletteColor=Number(b.dataset.selectColor);renderEditor();renderPalette()});
$('palette').addEventListener('change',e=>{const input=e.target.closest('[data-edit-color]');if(!input)return;const index=Number(input.dataset.editColor),hex=input.value;saveUndo();state.palette[index]=[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];renderPalette();setMessage('Renk paleti güncellendi.','success')});
function canvasPoint(e){const r=$('preview').getBoundingClientRect();return {x:Math.max(0,Math.min(state.width-1,Math.floor((e.clientX-r.left)*state.width/r.width))),y:Math.max(0,Math.min(state.height-1,Math.floor((e.clientY-r.top)*state.height/r.height)))}}
function selectRegion(e){if(!state.processed||state.paintMode)return;const p=canvasPoint(e),index=p.y*state.width+p.x,id=state.regionIds[index],region=state.regions.find(r=>r.id===id);if(!region)return;state.selectedRegion=region;renderEditor()}
$('preview').addEventListener('click',selectRegion);
function paintAt(e){const p=canvasPoint(e),radius=Number($('brushSize').value),color=Number($('paintColor').value);for(let y=Math.max(0,p.y-radius);y<=Math.min(state.height-1,p.y+radius);y++)for(let x=Math.max(0,p.x-radius);x<=Math.min(state.width-1,p.x+radius);x++)if((x-p.x)**2+(y-p.y)**2<=radius*radius)state.labels[y*state.width+x]=color}
$('preview').addEventListener('pointerdown',e=>{if(!state.paintMode||!state.processed)return;e.preventDefault();state.painting=true;saveUndo();$('preview').setPointerCapture(e.pointerId);paintAt(e)});
$('preview').addEventListener('pointermove',e=>{if(state.painting)paintAt(e)});
function finishPaint(){if(!state.painting)return;state.painting=false;compactPalette();rebuildRegionIndex();renderCurrentTemplate()}
$('preview').addEventListener('pointerup',finishPaint);$('preview').addEventListener('pointercancel',finishPaint);
$('paintMode').addEventListener('click',()=>{state.paintMode=!state.paintMode;$('preview').style.cursor=state.paintMode?'crosshair':'default';renderEditor()});
$('mergeRegion').addEventListener('click',()=>{if(!state.selectedRegion)return;const source=state.selectedRegion.id,target=Number($('mergeTarget').value);if(!Number.isInteger(target)||target===state.selectedRegion.color)return;saveUndo();for(let i=0;i<state.labels.length;i++)if(state.regionIds[i]===source)state.labels[i]=target;compactPalette();rebuildRegionIndex();renderCurrentTemplate()});
$('undo').addEventListener('click',()=>{const previous=state.undoStack.pop();if(!previous)return;state.labels=previous.labels;state.palette=previous.palette;rebuildRegionIndex();renderCurrentTemplate()});
$('brushSize').addEventListener('input',e=>$('brushValue').textContent=e.target.value+' px');
$('paintColor').addEventListener('change',e=>{state.selectedPaletteColor=Number(e.target.value)});
function updateCropControls(){$('cropControls').hidden=$('fitMode').value!=='cover'}
$('fitMode').addEventListener('change',updateCropControls);updateCropControls();
$('cropX').addEventListener('input',e=>$('cropXValue').textContent=e.target.value+'%');
$('cropY').addEventListener('input',e=>$('cropYValue').textContent=e.target.value+'%');
$('zoom').addEventListener('input',e=>$('zoomValue').textContent=e.target.value+'%');
$('loadProjects').addEventListener('click',loadProjects);
})();