import {prepareCanvas,downloadBlob,canvasPoint,rgbToHex,bytesToBase64} from './modules/image-canvas.mjs';
import {createProjectApi} from './modules/project-api.mjs';
'use strict';
(()=>{
const $=id=>document.getElementById(id),state={source:null,sourceLabel:'',width:0,height:0,labels:null,regionIds:null,palette:[],regions:[],processed:false,selectedRegion:null,selectedPaletteColor:0,paintMode:false,labelMode:false,labelPositions:{},lastRenderStats:null,generationStats:null,painting:false,undoStack:[]};let activeWorker=null,loadSequence=0;
function cancelWorker(){if(activeWorker){activeWorker.terminate();activeWorker=null;setBusy(false)}}
const setMessage=(text,type='')=>{$('message').textContent=text;$('message').className='notice'+(type?' '+type:'')};
const dims=()=> $('canvasSize').value.split('x').map(Number);
function setBusy(on){$('generate').disabled=on;$('generate').textContent=on?'İşleniyor…':'Şablon oluştur'}
async function loadFile(file){
 if(!file)return;const sequence=++loadSequence;cancelWorker();if(!/^image\/(jpeg|png|webp)$/.test(file.type)){setMessage('Desteklenmeyen dosya biçimi. JPG, PNG veya WebP seçin.','error');return}
 if(file.size>20*1024*1024){setMessage('Dosya 20 MB sınırını aşıyor.','error');return}
 try{const bitmap=await createImageBitmap(file);if(sequence!==loadSequence){bitmap.close();return}const maxPixels=600000,maxSide=1200,scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height),Math.sqrt(maxPixels/(bitmap.width*bitmap.height)));const w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale)),c=document.createElement('canvas');c.width=w;c.height=h;const cx=c.getContext('2d',{willReadFrequently:true});cx.fillStyle='#fff';cx.fillRect(0,0,w,h);cx.drawImage(bitmap,0,0,w,h);bitmap.close();state.source=c;state.sourceLabel='görsel';state.width=w;state.height=h;state.processed=false;state.labels=null;state.regionIds=null;state.undoStack=[];state.labelPositions={};state.labelMode=false;state.paintMode=false;state.painting=false;$('preview').style.cursor='default';$('regionEditor').hidden=true;$('palette').innerHTML='<span class="hint">Şablon oluşturulduğunda renkler burada listelenir.</span>';$('summary').textContent='';$('imageInfo').textContent=w+' × '+h+' px';$('preview').hidden=true;$('empty').hidden=false;$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;setMessage('Görsel hazır. Şablon ayarlarını seçip oluşturabilirsiniz.','success')}
 catch(e){if(sequence!==loadSequence)return;setMessage('Görsel açılamadı: '+e.message,'error')}
}
$('imageFile').addEventListener('change',e=>loadFile(e.target.files[0]));
$('uploadArea').addEventListener('dragover',e=>{e.preventDefault();$('uploadArea').classList.add('dragging')});
$('uploadArea').addEventListener('dragleave',()=>$('uploadArea').classList.remove('dragging'));
$('uploadArea').addEventListener('drop',e=>{e.preventDefault();$('uploadArea').classList.remove('dragging');loadFile(e.dataTransfer.files[0])});
$('colorCount').addEventListener('input',e=>$('colorValue').value=e.target.value);
$('minArea').addEventListener('input',e=>$('areaValue').value=e.target.value+' mm²');
['minWidthMm','minHeightMm','maxWidthMm','maxHeightMm'].forEach(id=>$(id).addEventListener('input',e=>{if(e.target.value!==''&&Number(e.target.value)<0)e.target.value='0'}));
function demo(){loadSequence++;cancelWorker();const c=document.createElement('canvas');c.width=640;c.height=480;const x=c.getContext('2d');const g=x.createLinearGradient(0,0,0,480);g.addColorStop(0,'#9bc9dc');g.addColorStop(.58,'#f0d1a0');g.addColorStop(1,'#3d7547');x.fillStyle=g;x.fillRect(0,0,640,480);x.fillStyle='#e8a64a';x.beginPath();x.arc(505,95,43,0,Math.PI*2);x.fill();x.fillStyle='#587c92';x.beginPath();x.moveTo(0,340);x.lineTo(175,155);x.lineTo(350,340);x.closePath();x.fill();x.fillStyle='#3c5f76';x.beginPath();x.moveTo(210,350);x.lineTo(430,180);x.lineTo(640,350);x.closePath();x.fill();x.fillStyle='#326d3e';for(let i=0;i<16;i++){x.beginPath();x.arc(i*44,435+(i%3)*7,30,0,Math.PI*2);x.fill()}state.source=c;state.sourceLabel='demo';state.width=640;state.height=480;state.processed=false;state.labels=null;state.regionIds=null;state.undoStack=[];state.labelPositions={};state.labelMode=false;state.paintMode=false;state.painting=false;$('preview').style.cursor='default';$('regionEditor').hidden=true;$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;$('palette').innerHTML='<span class="hint">Şablon oluşturulduğunda renkler burada listelenir.</span>';$('summary').textContent='';$('imageInfo').textContent='640 × 480 px · demo';$('preview').hidden=true;$('empty').hidden=false;setMessage('Örnek görsel hazır. Şablon oluşturabilirsiniz.','success')}
$('demo').addEventListener('click',demo);
$('reset').addEventListener('click',()=>{loadSequence++;cancelWorker();state.source=null;state.sourceLabel='';state.labels=null;state.regionIds=null;state.processed=false;state.undoStack=[];state.selectedRegion=null;state.labelPositions={};state.labelMode=false;state.paintMode=false;state.painting=false;$('preview').style.cursor='default';$('imageFile').value='';$('imageInfo').textContent='Henüz görsel seçilmedi';$('preview').hidden=true;$('empty').hidden=false;$('palette').innerHTML='<span class="hint">Şablon oluşturulduğunda renkler burada listelenir.</span>';$('summary').textContent='';$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;$('regionEditor').hidden=true;setMessage('Çalışma alanı sıfırlandı.')});

function renderPalette(){$('palette').innerHTML=state.palette.map((c,i)=>'<div class="swatch"><button type="button" class="swatch-select'+(i===state.selectedPaletteColor?' selected':'')+'" data-select-color="'+i+'"><canvas class="swatch-color" width="48" height="32" aria-hidden="true"></canvas><strong>'+(i+1)+'</strong></button><input type="color" class="swatch-edit" data-edit-color="'+i+'" value="'+rgbToHex(c)+'" aria-label="Renk '+(i+1)+' rengini düzenle"></div>').join('');$('palette').querySelectorAll('canvas[data-color],canvas.swatch-color').forEach(canvas=>{const button=canvas.closest('[data-select-color]'),c=state.palette[Number(button.dataset.selectColor)],ctx=canvas.getContext('2d');ctx.fillStyle='rgb('+c.join(',')+')';ctx.fillRect(0,0,48,32)})}

function saveUndo(){
 if(!state.labels)return;
 state.undoStack.push({labels:state.labels.slice(),palette:state.palette.map(c=>c.slice()),labelPositions:{...state.labelPositions}});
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
 state.regions=list.map(r=>({id:r.id,color:r.color,area:r.area,bounds:r.bounds,anchorX:r.anchorX,anchorY:r.anchorY}));
 state.regions.pixelOrder=list.pixelOrder;
 state.selectedRegion=null;
}
function renderEditor(){
 $('regionEditor').hidden=!state.processed;
 $('paintColor').innerHTML=state.palette.map((c,i)=>'<option value="'+i+'"'+(i===state.selectedPaletteColor?' selected':'')+'>Renk '+(i+1)+'</option>').join('');
 const current=state.selectedRegion;
 $('mergeTarget').innerHTML=state.palette.map((c,i)=>'<option value="'+i+'"'+(current&&i!==current.color?'':' disabled')+'>Renk '+(i+1)+'</option>').join('');
 if(current){const [cmW,cmH]=dims(),widthMm=current.bounds?(current.bounds.maxX-current.bounds.minX+1)*cmW*10/state.width:0,heightMm=current.bounds?(current.bounds.maxY-current.bounds.minY+1)*cmH*10/state.height:0;$('selectionInfo').textContent='Bölge '+(current.id+1)+' · Renk '+(current.color+1)+' · '+current.area+' piksel · '+widthMm.toFixed(1)+' × '+heightMm.toFixed(1)+' mm';$('mergeRegion').disabled=state.palette.length<2}
 else{$('selectionInfo').textContent='Düzenlemek için önizlemede bir bölgeye dokunun.';$('mergeRegion').disabled=true}
 $('paintMode').textContent=state.paintMode?'Fırça modu açık':'Fırça modu kapalı';
 $('paintMode').classList.toggle('active',state.paintMode);
 $('moveLabelMode').textContent=state.labelMode?'Numara konumunu seçin':'Numara taşıma modu';
 $('moveLabelMode').classList.toggle('active',state.labelMode);
 $('undo').disabled=!state.undoStack.length;
}
function renderCurrentTemplate(){
 const [canvasWidthCm]=dims();
 const renderStats=ColovarioEngine.renderTemplate($('preview'),state.labels,state.width,state.height,state.palette,state.regions,7,Number($('lineWidth').value),canvasWidthCm,3,state.labelPositions);
 state.lastRenderStats=renderStats;
 $('preview').hidden=false;$('empty').hidden=true;state.processed=true;$('downloadPng').disabled=false;$('downloadHighRes').disabled=false;$('downloadPdf').disabled=false;
 renderPalette();renderEditor();
 $('imageInfo').textContent=(state.source?state.source.width+' × '+state.source.height+' px'+(state.sourceLabel?' · '+state.sourceLabel:'')+' · ':'')+state.width+' × '+state.height+' px · düzenlenebilir şablon';
 const mergeStats=state.generationStats,quality=mergeStats?.geometryQuality;
 const qualityText=quality?' · yumuşatma sapması: alan %'+quality.maxAreaChangePct.toFixed(1)+' / çevre %'+quality.maxPerimeterChangePct.toFixed(1)+' · sınır kayması '+quality.maxBoundsShiftPx+' px':'';
 $('summary').textContent=state.regions.length+' bağlantılı bölge · '+state.palette.length+' renk · '+renderStats.skippedLabels+' numara gösterilemedi'+(mergeStats?' · '+mergeStats.mergedCount+' küçük bölge birleştirildi · '+mergeStats.remainingSmall+' küçük bölge kaldı':'')+(mergeStats?.oversizedRegions?.length?' · '+mergeStats.oversizedRegions.length+' bölge maksimum ölçüyü aşıyor':'')+(mergeStats?.undersizedRegions?.length?' · '+mergeStats.undersizedRegions.length+' bölge minimum ölçünün altında':'')+qualityText;
 const warnings=[];
 if(renderStats.skippedLabels)warnings.push('Bazı bölgeler için numara yerleşimi güvenli bulunmadığından atlandı.');
 if(mergeStats?.oversizedRegions?.length)warnings.push(mergeStats.oversizedRegions.length+' bölge belirlediğiniz maksimum fiziksel ölçüyü aşıyor. Fırça moduyla bu bölgeleri küçültebilirsiniz.');
 if(mergeStats?.undersizedRegions?.length)warnings.push(mergeStats.undersizedRegions.length+' bölge belirlediğiniz minimum fiziksel genişlik/yükseklik sınırının altında. Bu bölgeler komşu renkle birleştirilebilir.');
 if(quality&&(quality.maxAreaChangePct>12||quality.maxPerimeterChangePct>15||quality.maxBoundsShiftPx>1||quality.componentCountDelta>0))warnings.push('Organik yumuşatma kalite kontrolünde yüksek geometri sapması bulundu. Görseli kontrol edin; alan/çevre eşikleri %12/%15, sınır kayması 1 pikseldir.');
 if(warnings.length)setMessage(warnings.join(' '),'warning');else setMessage('Şablon güncellendi.','success');
 return renderStats;
}
function finishGeneration(data){
 if(data.error)throw new Error(data.error);
 state.labels=new Uint8Array(data.labels);state.regionIds=new Uint32Array(data.regionIds);
 state.palette=data.palette;state.regions=data.regions;state.regions.pixelOrder=new Int32Array(data.pixelOrder);state.width=data.width;state.height=data.height;
 state.labelPositions={};state.labelMode=false;state.lastRenderStats=null;state.generationStats={mergedCount:data.mergedCount||0,remainingSmall:data.remainingSmall||0,oversizedRegions:data.oversizedRegions||[],undersizedRegions:data.undersizedRegions||[],geometryQuality:data.geometryQuality||null};state.undoStack=[];renderCurrentTemplate();
}
async function generate(){
 if(!state.source){setMessage('Önce fotoğraf yükleyin veya örnek görseli seçin.','error');return}
 setBusy(true);setMessage('Görsel tuval oranına uyarlanıyor; renk ve bölge analizi arka planda çalışacak…');
 try{
  const [cmW,cmH]=dims(),working=prepareCanvas(state.source,cmW/cmH,$('fitMode').value,cmW,cmH,Number($('cropX').value)/100,Number($('cropY').value)/100,Number($('zoom').value)/100);
  const pixels=working.getContext('2d',{willReadFrequently:true}).getImageData(0,0,working.width,working.height).data;
  const minMm=Number($('minArea').value),minPixels=Math.max(1,minMm*(working.width/(cmW*10))*(working.height/(cmH*10))),maxWidthMm=Math.max(0,Number($('maxWidthMm').value)||0),maxHeightMm=Math.max(0,Number($('maxHeightMm').value)||0);
  if(activeWorker)activeWorker.terminate();
  const worker=new Worker('worker.js');activeWorker=worker;
  worker.onmessage=e=>{try{finishGeneration(e.data)}catch(err){console.error(err);setMessage('İşlem hatası: '+err.message,'error')}finally{worker.terminate();if(activeWorker===worker)activeWorker=null;setBusy(false)}};
  worker.onerror=e=>{console.error(e);worker.terminate();if(activeWorker===worker)activeWorker=null;setMessage('Arka plan işçisi hata verdi. Sayfayı yenileyip tekrar deneyin.','error');setBusy(false)};
  worker.postMessage({pixels:pixels.buffer,width:working.width,height:working.height,colorCount:Number($('colorCount').value),minPixels,canvasWidthCm:cmW,canvasHeightCm:cmH,maxWidthMm,maxHeightMm,minWidthMm:Math.max(0,Number($('minWidthMm').value)||0),minHeightMm:Math.max(0,Number($('minHeightMm').value)||0)},[pixels.buffer]);
 }catch(e){console.error(e);setMessage('İşlem başlatılamadı: '+e.message,'error');setBusy(false)}
}
$('generate').addEventListener('click',generate);
['canvasSize','fitMode','colorCount','minArea','minWidthMm','minHeightMm','maxWidthMm','maxHeightMm','lineWidth','cropX','cropY','zoom'].forEach(id=>$(id).addEventListener('change',()=>{if(activeWorker){cancelWorker();setMessage('Ayarlar değişti; işlem iptal edildi. Yeniden oluşturun.')}if(state.processed){state.processed=false;$('regionEditor').hidden=true;$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;setMessage('Ayar değişti. Yeni ayarlarla şablonu yeniden oluşturun.')}}));


$('downloadPng').addEventListener('click',()=>{if(!state.processed)return;$('preview').toBlob(b=>{if(b)downloadBlob('colovario-numbered-template.png',b)},'image/png')});
$('downloadHighRes').addEventListener('click',()=>{if(!state.processed)return;const [cmW]=dims(),canvas=document.createElement('canvas');ColovarioEngine.renderTemplate(canvas,state.labels,state.width,state.height,state.palette,state.regions,7,Number($('lineWidth').value),cmW,5,state.labelPositions);canvas.toBlob(b=>{if(b)downloadBlob('colovario-high-resolution-template.png',b)},'image/png')});
$('downloadPdf').addEventListener('click',()=>{if(!state.processed)return;const [cmW,cmH]=dims(),bytes=ColovarioEngine.buildPrintPdf(state.labels,state.width,state.height,state.regions,cmW,cmH,Number($('lineWidth').value),state.labelPositions);downloadBlob('colovario-print-template.pdf',new Blob([bytes],{type:'application/pdf'}))});
function askProjectTitle(){const dialog=$('projectDialog'),input=$('projectTitle');input.value='Colovario çalışmam';dialog.returnValue='';return new Promise(resolve=>{dialog.addEventListener('close',()=>resolve(dialog.returnValue==='save'?input.value.trim():''),{once:true});dialog.showModal()})}
function askToken(){const dialog=$('tokenDialog'),input=$('apiTokenInput');input.value='';dialog.returnValue='';return new Promise(resolve=>{dialog.addEventListener('close',()=>resolve(dialog.returnValue==='confirm'?input.value.trim():''),{once:true});dialog.showModal()})}
const projectApi=createProjectApi(askToken),api=(path,options)=>projectApi.request(path,options);
$('saveProject').addEventListener('click',async()=>{const title=await askProjectTitle();if(!title)return;const settings={canvasSize:$('canvasSize').value,fitMode:$('fitMode').value,cropX:Number($('cropX').value),cropY:Number($('cropY').value),zoom:Number($('zoom').value),colorCount:Number($('colorCount').value),minAreaMm2:Number($('minArea').value),minWidthMm:Number($('minWidthMm').value)||0,minHeightMm:Number($('minHeightMm').value)||0,maxWidthMm:Number($('maxWidthMm').value)||0,maxHeightMm:Number($('maxHeightMm').value)||0,lineWidth:Number($('lineWidth').value),imageWidth:state.source?.width||0,imageHeight:state.source?.height||0};const imageData=state.source?state.source.toDataURL('image/jpeg',.88):null,templateData=state.processed?bytesToBase64(state.labels):null,templateMeta=state.processed?{width:state.width,height:state.height,palette:state.palette,labelPositions:state.labelPositions,generationStats:state.generationStats}:null;try{const r=await api('/api/projects',{method:'POST',body:JSON.stringify({title,settings,imageData,templateData,templateMeta})});setMessage('Proje sunucuya kaydedildi: '+r.item.title,'success');await loadProjects()}catch(e){setMessage('Proje kaydedilemedi. Node sunucusunu çalıştırın; statik hosting üzerinde API mevcut değildir.','error')}});
async function loadProjects(){try{const r=await api('/api/projects');$('projects').innerHTML=r.items.length?r.items.map(p=>'<div class="project-item"><span>'+escapeHtml(p.title)+'<small>'+(p.hasImage?' · görsel kayıtlı':' · görsel yok')+(p.hasTemplate?' · şablon kayıtlı':'')+'</small></span><span><button type="button" data-project="'+p.id+'">Yükle</button> <button type="button" data-delete="'+p.id+'" aria-label="Projeyi sil">Sil</button></span></div>').join(''):'<span class="hint">Henüz kayıtlı proje yok.</span>';setMessage(r.count+' kayıtlı proje bulundu.','success')}catch(e){$('projects').innerHTML='<span class="hint">Proje API bağlantısı yok. Node sunucusu ile çalıştırıldığında kayıt ve listeleme açılır.</span>'}}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('projects').addEventListener('click',async e=>{const remove=e.target.closest('[data-delete]');if(remove){try{await api('/api/projects/'+remove.dataset.delete,{method:'DELETE'});await loadProjects()}catch(err){setMessage('Proje silinemedi: '+err.message,'error')}return}const b=e.target.closest('[data-project]');if(!b)return;const sequence=++loadSequence;cancelWorker();state.paintMode=false;state.painting=false;state.source=null;state.sourceLabel='';state.processed=false;state.labels=null;state.regionIds=null;state.regions=[];state.palette=[];state.undoStack=[];state.selectedRegion=null;state.labelPositions={};state.labelMode=false;state.width=0;state.height=0;$('preview').style.cursor='default';$('preview').hidden=true;$('empty').hidden=false;$('regionEditor').hidden=true;$('palette').innerHTML='<span class="hint">Şablon oluşturulduğunda renkler burada listelenir.</span>';$('summary').textContent='';$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;try{const r=await api('/api/projects/'+b.dataset.project);if(sequence!==loadSequence)return;const s=r.item.settings;$('canvasSize').value=s.canvasSize||'40x50';$('fitMode').value=s.fitMode||'cover';$('cropX').value=s.cropX??50;$('cropY').value=s.cropY??50;$('zoom').value=s.zoom??100;$('cropXValue').textContent=$('cropX').value+'%';$('cropYValue').textContent=$('cropY').value+'%';$('zoomValue').textContent=$('zoom').value+'%';updateCropControls();$('colorCount').value=s.colorCount||12;$('colorValue').value=$('colorCount').value;$('minArea').value=s.minAreaMm2||3;$('areaValue').value=$('minArea').value+' mm²';$('minWidthMm').value=s.minWidthMm??0;$('minHeightMm').value=s.minHeightMm??0;$('maxWidthMm').value=s.maxWidthMm??0;$('maxHeightMm').value=s.maxHeightMm??0;$('lineWidth').value=s.lineWidth||.18;state.processed=false;state.labels=null;state.regionIds=null;state.undoStack=[];$('regionEditor').hidden=true;$('downloadPng').disabled=true;$('downloadHighRes').disabled=true;$('downloadPdf').disabled=true;$('regionEditor').hidden=true;$('preview').hidden=true;$('empty').hidden=false;if(r.item.hasImage){const imageBlob=await projectApi.requestBlob('/api/projects/'+b.dataset.project+'/image');if(sequence!==loadSequence)return;const bitmap=await createImageBitmap(imageBlob);if(sequence!==loadSequence){bitmap.close();return}const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();state.source=canvas;state.sourceLabel='kayıtlı görsel';$('imageInfo').textContent=canvas.width+' × '+canvas.height+' px · kayıtlı görsel'}else{state.source=null;state.sourceLabel='';$('imageInfo').textContent='Projede kayıtlı görsel yok'}if(r.item.hasTemplate&&r.item.templateMeta){const templateBlob=await projectApi.requestBlob('/api/projects/'+b.dataset.project+'/template');if(sequence!==loadSequence)return;const meta=r.item.templateMeta;state.labels=new Uint8Array(await templateBlob.arrayBuffer());state.width=meta.width;state.height=meta.height;state.palette=meta.palette;state.labelPositions=meta.labelPositions||{};state.generationStats=meta.generationStats||null;state.processed=true;rebuildRegionIndex();renderCurrentTemplate();setMessage('Kaydedilmiş şablon ve düzenlemeler geri yüklendi.','success')}else{state.processed=false;state.generationStats=null;$('preview').hidden=true;$('empty').hidden=false;$('regionEditor').hidden=true;setMessage('Proje ve görsel yüklendi. Şablonu yeniden oluşturabilirsiniz.','success')}}catch(err){if(sequence!==loadSequence)return;setMessage('Proje yüklenemedi: '+err.message,'error')}});
$('palette').addEventListener('click',e=>{const b=e.target.closest('[data-select-color]');if(!b)return;state.selectedPaletteColor=Number(b.dataset.selectColor);renderEditor();renderPalette()});
$('palette').addEventListener('change',e=>{const input=e.target.closest('[data-edit-color]');if(!input)return;const index=Number(input.dataset.editColor),hex=input.value;saveUndo();state.palette[index]=[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];renderPalette();setMessage('Renk paleti güncellendi.','success')});

function selectRegion(e){
 if(!state.processed||!state.labels)return;
 const p=canvasPoint($('preview'),e,state.width,state.height),index=p.y*state.width+p.x;
 if(index<0||index>=state.labels.length)return;
 const color=state.labels[index],id=state.regionIds?.[index];
 let region=state.regions.find(r=>r.id===id&&r.color===color);
 if(!region)region=state.regions.find(r=>r.color===color);
 if(!region)return;
 if(state.labelMode){
  saveUndo();const previous=state.labelPositions[region.id];
  state.labelPositions={...state.labelPositions,[region.id]:{x:p.x,y:p.y}};
  state.labelMode=false;$('preview').style.cursor='default';
  const stats=renderCurrentTemplate();
  if(!stats.drawnRegionIds.includes(region.id)){
   if(previous)state.labelPositions[region.id]=previous;else delete state.labelPositions[region.id];
   renderCurrentTemplate();state.selectedRegion=region;renderEditor();
   setMessage('Bu konum numarayı bölgenin içinde tutmuyor. Önceki konum korundu.','warning');return;
  }
  state.selectedRegion=region;renderEditor();setMessage('Numara konumu güncellendi.','success');return;
 }
 if(state.paintMode)return;
 state.selectedRegion=region;renderEditor();
}
$('preview').addEventListener('click',selectRegion);
function paintAt(e){const p=canvasPoint($('preview'),e,state.width,state.height),radius=Number($('brushSize').value),color=Number($('paintColor').value);for(let y=Math.max(0,p.y-radius);y<=Math.min(state.height-1,p.y+radius);y++)for(let x=Math.max(0,p.x-radius);x<=Math.min(state.width-1,p.x+radius);x++)if((x-p.x)**2+(y-p.y)**2<=radius*radius)state.labels[y*state.width+x]=color}
$('preview').addEventListener('pointerdown',e=>{if(!state.paintMode||!state.processed)return;e.preventDefault();state.painting=true;saveUndo();$('preview').setPointerCapture(e.pointerId);paintAt(e)});
$('preview').addEventListener('pointermove',e=>{if(state.painting)paintAt(e)});
function finishPaint(){if(!state.painting)return;state.painting=false;compactPalette();rebuildRegionIndex();state.labelPositions={};renderCurrentTemplate()}
$('preview').addEventListener('pointerup',finishPaint);$('preview').addEventListener('pointercancel',finishPaint);
$('paintMode').addEventListener('click',()=>{state.paintMode=!state.paintMode;if(state.paintMode)state.labelMode=false;$('preview').style.cursor=state.paintMode?'crosshair':'default';renderEditor()});
$('mergeRegion').addEventListener('click',()=>{if(!state.selectedRegion)return;const source=state.selectedRegion.id,target=Number($('mergeTarget').value);if(!Number.isInteger(target)||target===state.selectedRegion.color)return;saveUndo();for(let i=0;i<state.labels.length;i++)if(state.regionIds[i]===source)state.labels[i]=target;compactPalette();rebuildRegionIndex();state.labelPositions={};renderCurrentTemplate()});
$('moveLabelMode').addEventListener('click',()=>{state.labelMode=!state.labelMode;if(state.labelMode)state.paintMode=false;$('preview').style.cursor=state.labelMode?'crosshair':'default';renderEditor()});
$('undo').addEventListener('click',()=>{const previous=state.undoStack.pop();if(!previous)return;state.labels=previous.labels;state.palette=previous.palette;state.labelPositions=previous.labelPositions||{};rebuildRegionIndex();renderCurrentTemplate()});
$('brushSize').addEventListener('input',e=>$('brushValue').textContent=e.target.value+' px');
$('paintColor').addEventListener('change',e=>{state.selectedPaletteColor=Number(e.target.value)});
function updateCropControls(){$('cropControls').hidden=$('fitMode').value!=='cover'}
$('fitMode').addEventListener('change',updateCropControls);updateCropControls();
$('cropX').addEventListener('input',e=>$('cropXValue').textContent=e.target.value+'%');
$('cropY').addEventListener('input',e=>$('cropYValue').textContent=e.target.value+'%');
$('zoom').addEventListener('input',e=>$('zoomValue').textContent=e.target.value+'%');
$('loadProjects').addEventListener('click',loadProjects);
})();