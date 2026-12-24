'use strict';
(()=>{
const $=id=>document.getElementById(id),state={source:null,width:0,height:0,labels:null,palette:[],regions:[],processed:false};let activeWorker=null,loadSequence=0;
function cancelWorker(){if(activeWorker){activeWorker.terminate();activeWorker=null;setBusy(false)}}
const setMessage=(text,type='')=>{$('message').textContent=text;$('message').className='notice'+(type?' '+type:'')};
const dims=()=> $('canvasSize').value.split('x').map(Number);
function setBusy(on){$('generate').disabled=on;$('generate').textContent=on?'İşleniyor…':'Şablon oluştur'}
async function loadFile(file){
 if(!file)return;const sequence=++loadSequence;cancelWorker();if(!/^image\/(jpeg|png|webp)$/.test(file.type)){setMessage('Desteklenmeyen dosya biçimi. JPG, PNG veya WebP seçin.','error');return}
 if(file.size>20*1024*1024){setMessage('Dosya 20 MB sınırını aşıyor.','error');return}
 try{const bitmap=await createImageBitmap(file);if(sequence!==loadSequence){bitmap.close();return}const maxPixels=600000,maxSide=1200,scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height),Math.sqrt(maxPixels/(bitmap.width*bitmap.height)));const w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale)),c=document.createElement('canvas');c.width=w;c.height=h;const cx=c.getContext('2d',{willReadFrequently:true});cx.fillStyle='#fff';cx.fillRect(0,0,w,h);cx.drawImage(bitmap,0,0,w,h);bitmap.close();state.source=c;state.width=w;state.height=h;state.processed=false;state.labels=null;$('imageInfo').textContent=w+' × '+h+' px';$('preview').hidden=true;$('empty').hidden=false;$('downloadPng').disabled=$('downloadSvg').disabled=$('downloadHpgl').disabled=true;setMessage('Görsel hazır. Şablon ayarlarını seçip oluşturabilirsiniz.','success')}
 catch(e){setMessage('Görsel açılamadı: '+e.message,'error')}
}
$('imageFile').addEventListener('change',e=>loadFile(e.target.files[0]));
$('uploadArea').addEventListener('dragover',e=>{e.preventDefault();$('uploadArea').classList.add('dragging')});
$('uploadArea').addEventListener('dragleave',()=>$('uploadArea').classList.remove('dragging'));
$('uploadArea').addEventListener('drop',e=>{e.preventDefault();$('uploadArea').classList.remove('dragging');loadFile(e.dataTransfer.files[0])});
$('colorCount').addEventListener('input',e=>$('colorValue').value=e.target.value);
$('minArea').addEventListener('input',e=>$('areaValue').value=e.target.value+' mm²');
function demo(){loadSequence++;cancelWorker();const c=document.createElement('canvas');c.width=640;c.height=480;const x=c.getContext('2d');const g=x.createLinearGradient(0,0,0,480);g.addColorStop(0,'#9bc9dc');g.addColorStop(.58,'#f0d1a0');g.addColorStop(1,'#3d7547');x.fillStyle=g;x.fillRect(0,0,640,480);x.fillStyle='#e8a64a';x.beginPath();x.arc(505,95,43,0,Math.PI*2);x.fill();x.fillStyle='#587c92';x.beginPath();x.moveTo(0,340);x.lineTo(175,155);x.lineTo(350,340);x.closePath();x.fill();x.fillStyle='#3c5f76';x.beginPath();x.moveTo(210,350);x.lineTo(430,180);x.lineTo(640,350);x.closePath();x.fill();x.fillStyle='#326d3e';for(let i=0;i<16;i++){x.beginPath();x.arc(i*44,435+(i%3)*7,30,0,Math.PI*2);x.fill()}state.source=c;state.width=640;state.height=480;state.processed=false;state.labels=null;$('downloadPng').disabled=$('downloadSvg').disabled=$('downloadHpgl').disabled=true;$('palette').innerHTML='<span class="hint">Şablon oluşturulduğunda renkler burada listelenir.</span>';$('summary').textContent='';$('imageInfo').textContent='640 × 480 px · demo';$('preview').hidden=true;$('empty').hidden=false;setMessage('Örnek görsel hazır. Şablon oluşturabilirsiniz.','success')}
$('demo').addEventListener('click',demo);
$('reset').addEventListener('click',()=>{loadSequence++;cancelWorker();state.source=null;state.labels=null;state.processed=false;$('imageFile').value='';$('imageInfo').textContent='Henüz görsel seçilmedi';$('preview').hidden=true;$('empty').hidden=false;$('palette').innerHTML='<span class="hint">Şablon oluşturulduğunda renkler burada listelenir.</span>';$('summary').textContent='';$('downloadPng').disabled=$('downloadSvg').disabled=$('downloadHpgl').disabled=true;setMessage('Çalışma alanı sıfırlandı.')});
function renderPalette(){$('palette').innerHTML=state.palette.map((c,i)=>'<div class="swatch"><canvas class="swatch-color" width="48" height="32" data-color="'+i+'" aria-label="Renk '+(i+1)+'"></canvas><strong>'+(i+1)+'</strong></div>').join('');$('palette').querySelectorAll('canvas[data-color]').forEach(canvas=>{const c=state.palette[Number(canvas.dataset.color)],ctx=canvas.getContext('2d');ctx.fillStyle='rgb('+c.join(',')+')';ctx.fillRect(0,0,48,32)})}
function prepareCanvas(source,ratio,mode){
 const maxPixels=600000,maxSide=1000,[cmW,cmH]=dims();let a=cmW,b=cmH;while(b){const t=a%b;a=b;b=t}const unitW=cmW/a,unitH=cmH/a;
 const factor=Math.max(1,Math.floor(Math.min(maxSide/unitW,maxSide/unitH,Math.sqrt(maxPixels/(unitW*unitH))))),w=unitW*factor,h=unitH*factor;
 const out=document.createElement('canvas');out.width=w;out.height=h;const ctx=out.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
 const sw=source.width,sh=source.height,sourceRatio=sw/sh;
 if(mode==='cover'){let sx=0,sy=0,cw=sw,ch=sh;if(sourceRatio>ratio){cw=sh*ratio;sx=(sw-cw)/2}else{ch=sw/ratio;sy=(sh-ch)/2}ctx.drawImage(source,sx,sy,cw,ch,0,0,w,h)}
 else{const scale=Math.min(w/sw,h/sh),dw=sw*scale,dh=sh*scale;ctx.drawImage(source,(w-dw)/2,(h-dh)/2,dw,dh)}
 return out;
}
function finishGeneration(data){
 if(data.error)throw new Error(data.error);
 state.labels=new Uint8Array(data.labels);state.palette=data.palette;state.regions=data.regions;state.width=data.width;state.height=data.height;
 const renderStats=ColovarioEngine.renderTemplate($('preview'),state.labels,state.width,state.height,state.palette,state.regions);
 $('preview').hidden=false;$('empty').hidden=true;state.processed=true;
 $('downloadPng').disabled=$('downloadSvg').disabled=$('downloadHpgl').disabled=false;renderPalette();
 $('imageInfo').textContent=state.width+' × '+state.height+' px · tuval oranı eşlendi';
 $('summary').textContent=state.regions.length+' bağlantılı bölge · '+state.palette.length+' renk · '+data.mergedCount+' küçük bölge birleştirildi · '+data.remainingSmall+' küçük bölge eşik altında · '+renderStats.skippedLabels+' numara çakışma/alan nedeniyle gösterilmedi';
 const needsReview=data.remainingSmall||renderStats.skippedLabels;setMessage(needsReview?'Bazı bölgeler veya numaralar otomatik yerleştirilemedi; üretimden önce şablonu kontrol edin.':'Şablon oluşturuldu. Çıktıyı kullanmadan önce çizgileri ve numaraları kontrol edin.',needsReview?'warning':'success');
}
async function generate(){
 if(!state.source){setMessage('Önce fotoğraf yükleyin veya örnek görseli seçin.','error');return}
 setBusy(true);setMessage('Görsel tuval oranına uyarlanıyor; renk ve bölge analizi arka planda çalışacak…');
 try{
  const [cmW,cmH]=dims(),working=prepareCanvas(state.source,cmW/cmH,$('fitMode').value);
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
['canvasSize','fitMode','colorCount','minArea','lineWidth'].forEach(id=>$(id).addEventListener('change',()=>{if(activeWorker){cancelWorker();setMessage('Ayarlar değişti; işlem iptal edildi. Yeniden oluşturun.')}if(state.processed){state.processed=false;$('downloadPng').disabled=$('downloadSvg').disabled=$('downloadHpgl').disabled=true;setMessage('Ayar değişti. Yeni ayarlarla şablonu yeniden oluşturun.')}}));

function download(name,blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)}
$('downloadPng').addEventListener('click',()=>{if(!state.processed)return;$('preview').toBlob(b=>{if(b)download('colovario-numbered-template.png',b)},'image/png')});
$('downloadSvg').addEventListener('click',()=>{if(!state.processed)return;const [w,h]=dims(),svg=ColovarioEngine.buildCutSvg(state.labels,state.width,state.height,w,h,Number($('lineWidth').value));download('colovario-cut-lines.svg',new Blob([svg],{type:'image/svg+xml'}))});
$('downloadHpgl').addEventListener('click',()=>{if(!state.processed)return;const [w,h]=dims(),hpgl=ColovarioEngine.buildHpgl(state.labels,state.width,state.height,w,h);download('colovario-cut-lines.plt',new Blob([hpgl],{type:'application/vnd.hp-hpgl'}))});
let apiToken=sessionStorage.getItem('colovario-api-token')||'';async function api(path,options={}){const request=()=>fetch(path,{...options,headers:{'content-type':'application/json',...(apiToken?{authorization:'Bearer '+apiToken}:{}),...(options.headers||{})}});let r=await request();if(r.status===401){const value=prompt('Sunucu API erişim anahtarını girin:');if(!value)throw new Error('API erişimi iptal edildi.');apiToken=value;sessionStorage.setItem('colovario-api-token',value);r=await request()}if(!r.ok)throw new Error('API '+r.status);return r.json()}
$('saveProject').addEventListener('click',async()=>{const title=prompt('Proje adı?','Colovario çalışmam');if(!title)return;const settings={canvasSize:$('canvasSize').value,colorCount:Number($('colorCount').value),minAreaMm2:Number($('minArea').value),lineWidth:Number($('lineWidth').value),imageWidth:state.width,imageHeight:state.height};try{const r=await api('/api/projects',{method:'POST',body:JSON.stringify({title,settings})});setMessage('Proje sunucuya kaydedildi: '+r.item.title,'success');await loadProjects()}catch(e){setMessage('Proje kaydedilemedi. Node sunucusunu çalıştırın; statik hosting üzerinde API mevcut değildir.','error')}});
async function loadProjects(){try{const r=await api('/api/projects');$('projects').innerHTML=r.items.length?r.items.map(p=>'<div class="project-item"><span>'+escapeHtml(p.title)+'</span><span><button type="button" data-project="'+p.id+'">Yükle</button> <button type="button" data-delete="'+p.id+'" aria-label="Projeyi sil">Sil</button></span></div>').join(''):'<span class="hint">Henüz kayıtlı proje yok.</span>';setMessage(r.count+' kayıtlı proje bulundu.','success')}catch(e){$('projects').innerHTML='<span class="hint">Proje API bağlantısı yok. Node sunucusu ile çalıştırıldığında kayıt ve listeleme açılır.</span>'}}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('projects').addEventListener('click',async e=>{const remove=e.target.closest('[data-delete]');if(remove){try{await api('/api/projects/'+remove.dataset.delete,{method:'DELETE'});await loadProjects()}catch(err){setMessage('Proje silinemedi: '+err.message,'error')}return}const b=e.target.closest('[data-project]');if(!b)return;try{const r=await api('/api/projects/'+b.dataset.project);const s=r.item.settings;$('canvasSize').value=s.canvasSize||'40x50';$('colorCount').value=s.colorCount||12;$('colorValue').value=$('colorCount').value;$('minArea').value=s.minAreaMm2||3;$('areaValue').value=$('minArea').value+' mm²';$('lineWidth').value=s.lineWidth||.18;state.processed=false;$('downloadPng').disabled=$('downloadSvg').disabled=$('downloadHpgl').disabled=true;setMessage('Proje ayarları yüklendi. Görseli yükleyip şablonu yeniden oluşturun.','success')}catch(err){setMessage('Proje yüklenemedi: '+err.message,'error')}});
$('loadProjects').addEventListener('click',loadProjects);
})();