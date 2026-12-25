'use strict';
const http=require('node:http');
const fs=require('node:fs/promises');
const fsSync=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const ROOT=__dirname,DATA_DIR=path.join(ROOT,'.data'),DB_PATH=path.join(DATA_DIR,'colovario.sqlite'),ASSET_DIR=path.join(DATA_DIR,'assets'),LEGACY_DATA=path.join(DATA_DIR,'projects.json');
const PORT=Number(process.env.PORT)||3000,HOST=process.env.HOST||'127.0.0.1',API_TOKEN=process.env.API_TOKEN||'',MAX_BODY=6*1024*1024;
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
fsSync.mkdirSync(DATA_DIR,{recursive:true});fsSync.mkdirSync(ASSET_DIR,{recursive:true});
const db=new DatabaseSync(DB_PATH);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,title TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,settings_json TEXT NOT NULL,image_file TEXT,template_file TEXT,template_meta_json TEXT);
CREATE INDEX IF NOT EXISTS projects_updated_at_idx ON projects(updated_at DESC);`);
const projectColumns=new Set(db.prepare('PRAGMA table_info(projects)').all().map(column=>column.name));
if(!projectColumns.has('template_file'))db.exec('ALTER TABLE projects ADD COLUMN template_file TEXT');
if(!projectColumns.has('template_meta_json'))db.exec('ALTER TABLE projects ADD COLUMN template_meta_json TEXT');
function cleanSettings(raw){
 raw=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
 return {canvasSize:/^(30x40|40x50|50x65|60x80)$/.test(raw.canvasSize)?raw.canvasSize:'40x50',fitMode:raw.fitMode==='contain'?'contain':'cover',
 cropX:Number.isFinite(Number(raw.cropX))?Math.max(0,Math.min(100,Number(raw.cropX))):50,cropY:Number.isFinite(Number(raw.cropY))?Math.max(0,Math.min(100,Number(raw.cropY))):50,
 zoom:Number.isFinite(Number(raw.zoom))?Math.max(100,Math.min(200,Number(raw.zoom))):100,
 colorCount:Number.isInteger(raw.colorCount)?Math.max(4,Math.min(30,raw.colorCount)):12,minAreaMm2:Number.isFinite(raw.minAreaMm2)?Math.max(1,Math.min(25,raw.minAreaMm2)):3,
 minWidthMm:Number.isFinite(Number(raw.minWidthMm))?Math.max(0,Math.min(600,Number(raw.minWidthMm))):0,minHeightMm:Number.isFinite(Number(raw.minHeightMm))?Math.max(0,Math.min(800,Number(raw.minHeightMm))):0,
 maxWidthMm:Number.isFinite(Number(raw.maxWidthMm))?Math.max(0,Math.min(600,Number(raw.maxWidthMm))):0,maxHeightMm:Number.isFinite(Number(raw.maxHeightMm))?Math.max(0,Math.min(800,Number(raw.maxHeightMm))):0,
 lineWidth:[.12,.18,.25].includes(Number(raw.lineWidth))?Number(raw.lineWidth):.18,
 imageWidth:Number.isInteger(raw.imageWidth)?Math.max(0,Math.min(1200,raw.imageWidth)):0,imageHeight:Number.isInteger(raw.imageHeight)?Math.max(0,Math.min(1200,raw.imageHeight)):0};
}
function fromRow(row){return row?{id:row.id,title:row.title,createdAt:row.created_at,updatedAt:row.updated_at,settings:JSON.parse(row.settings_json),hasImage:Boolean(row.image_file),imageFile:row.image_file||null,hasTemplate:Boolean(row.template_file),templateFile:row.template_file||null,templateMeta:row.template_meta_json?JSON.parse(row.template_meta_json):null}:null}
function publicProject(row,includeTemplateMeta=false){const item=fromRow(row);if(item){delete item.imageFile;delete item.templateFile;if(!includeTemplateMeta)delete item.templateMeta}return item}
function getRow(id){return db.prepare('SELECT * FROM projects WHERE id=?').get(id)||null}
function readStore(){return db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all().map(fromRow)}
function migrateLegacy(){
 if(!fsSync.existsSync(LEGACY_DATA))return;
 let legacy=[];try{const parsed=JSON.parse(fsSync.readFileSync(LEGACY_DATA,'utf8'));if(Array.isArray(parsed))legacy=parsed}catch(error){process.stderr.write('Legacy project migration skipped: '+error.message+'\n');return}
 const insert=db.prepare('INSERT OR IGNORE INTO projects(id,title,created_at,updated_at,settings_json,image_file,template_file,template_meta_json) VALUES(?,?,?,?,?,?,?,?)');db.exec('BEGIN IMMEDIATE');
 try{for(const item of legacy){if(!item||typeof item.id!=='string'||typeof item.title!=='string')continue;insert.run(item.id,item.title,item.createdAt||new Date().toISOString(),item.updatedAt||new Date().toISOString(),JSON.stringify(cleanSettings(item.settings)),null,null,null)}
 db.exec('COMMIT');fsSync.renameSync(LEGACY_DATA,LEGACY_DATA+'.migrated')}catch(error){db.exec('ROLLBACK');throw error}
}
migrateLegacy();
async function saveImage(dataUrl){
 if(typeof dataUrl!=='string')throw Object.assign(new Error('Görsel verisi geçersiz.'),{status:422});
 const match=/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
 if(!match)throw Object.assign(new Error('Yalnızca JPEG proje görseli kabul edilir.'),{status:422});
 const bytes=Buffer.from(match[1],'base64');
 if(bytes.length<4||bytes.length>2.5*1024*1024||bytes[0]!==0xff||bytes[1]!==0xd8||bytes[2]!==0xff)throw Object.assign(new Error('JPEG görsel boyutu veya içeriği geçersiz.'),{status:422});
 const name=crypto.randomUUID()+'.jpg',target=path.join(ASSET_DIR,name),temp=target+'.tmp';await fs.writeFile(temp,bytes,{flag:'wx'});await fs.rename(temp,target);return name;
}
async function removeImage(name){if(!name)return;const safe=path.basename(name);if(safe!==name)return;await fs.unlink(path.join(ASSET_DIR,safe)).catch(error=>{if(error.code!=='ENOENT')throw error})}
function cleanTemplateMeta(raw,byteLength){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Object.assign(new Error('Şablon bilgileri geçersiz.'),{status:422});
 const width=Number(raw.width),height=Number(raw.height);
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>1200||height>1200||width*height!==byteLength)throw Object.assign(new Error('Şablon ölçüleri ve verisi eşleşmiyor.'),{status:422});
 if(!Array.isArray(raw.palette)||raw.palette.length<1||raw.palette.length>48||raw.palette.some(c=>!Array.isArray(c)||c.length!==3||c.some(v=>!Number.isInteger(v)||v<0||v>255)))throw Object.assign(new Error('Şablon renk paleti geçersiz.'),{status:422});
 const source=raw.labelPositions&&typeof raw.labelPositions==='object'&&!Array.isArray(raw.labelPositions)?raw.labelPositions:{},entries=Object.entries(source);
 if(entries.length>10000)throw Object.assign(new Error('Şablon numara konumları sınırı aşıyor.'),{status:422});
 const labelPositions={};
 for(const [key,value] of entries){const id=Number(key),x=Number(value?.x),y=Number(value?.y);if(Number.isInteger(id)&&id>=0&&Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<width&&y>=0&&y<height)labelPositions[id]={x,y}}
 const generationStats=raw.generationStats&&typeof raw.generationStats==='object'?{mergedCount:Math.max(0,Math.floor(Number(raw.generationStats.mergedCount)||0)),remainingSmall:Math.max(0,Math.floor(Number(raw.generationStats.remainingSmall)||0)),oversizedRegions:Array.isArray(raw.generationStats.oversizedRegions)?raw.generationStats.oversizedRegions.slice(0,10000).map(r=>({id:Math.max(0,Math.floor(Number(r?.id)||0)),widthMm:Math.max(0,Number(r?.widthMm)||0),heightMm:Math.max(0,Number(r?.heightMm)||0)})):[]}:null;
 return {width,height,palette:raw.palette.map(c=>c.slice()),labelPositions,generationStats};
}
async function saveTemplate(data,meta){
 if(typeof data!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Object.assign(new Error('Şablon verisi geçersiz.'),{status:422});
 const bytes=Buffer.from(data,'base64');
 if(bytes.length<1||bytes.length>1.2*1024*1024)throw Object.assign(new Error('Şablon verisi boyut sınırını aşıyor.'),{status:422});
 const clean=cleanTemplateMeta(meta,bytes.length);if(bytes.some(value=>value>=clean.palette.length))throw Object.assign(new Error('Şablon etiketlerinde geçersiz renk indeksi var.'),{status:422});const name=crypto.randomUUID()+'.bin',target=path.join(ASSET_DIR,name),temp=target+'.tmp';
 await fs.writeFile(temp,bytes,{flag:'wx'});await fs.rename(temp,target);return {name,meta:clean};
}
async function removeAsset(name){if(!name)return;const safe=path.basename(name);if(safe!==name)return;await fs.unlink(path.join(ASSET_DIR,safe)).catch(error=>{if(error.code!=='ENOENT')throw error})}
function send(res,status,data){if(res.headersSent){if(!res.writableEnded)res.end();return}const body=JSON.stringify(data);res.writeHead(status,{'content-type':'application/json; charset=utf-8','content-length':Buffer.byteLength(body),'cache-control':'no-store','x-content-type-options':'nosniff'});res.end(body)}
function sendBuffer(res,status,type,buffer){if(res.headersSent){if(!res.writableEnded)res.end();return}res.writeHead(status,{'content-type':type,'content-length':buffer.length,'cache-control':'private, no-store','x-content-type-options':'nosniff'});res.end(buffer)}
async function bodyJson(req){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY)throw Object.assign(new Error('İstek gövdesi çok büyük.'),{status:413});chunks.push(chunk)}try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}catch{throw Object.assign(new Error('Geçersiz JSON.'),{status:400})}}
function validTitle(value){const title=String(value||'').trim();if(!title||title.length>80)throw Object.assign(new Error('Proje adı 1–80 karakter olmalı.'),{status:422});return title}
async function api(req,res,url){
 if(req.method==='GET'&&url.pathname==='/api/health')return send(res,200,{ok:true,service:'colovario-api',version:'0.3.0',storage:'sqlite'});
 if(API_TOKEN&&req.headers.authorization!=='Bearer '+API_TOKEN)return send(res,401,{error:'Unauthorized'});
 if(req.method==='GET'&&url.pathname==='/api/projects'){const items=db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all().map(publicProject);return send(res,200,{items,count:items.length})}
 if(req.method==='POST'&&url.pathname==='/api/projects'){
  const data=await bodyJson(req),title=validTitle(data.title),settings=cleanSettings(data.settings),now=new Date().toISOString(),id=crypto.randomUUID();let imageFile=null,template=null,excess=[];
  try{if(data.imageData)imageFile=await saveImage(data.imageData);if(data.templateData)template=await saveTemplate(data.templateData,data.templateMeta);
   db.exec('BEGIN IMMEDIATE');db.prepare('INSERT INTO projects(id,title,created_at,updated_at,settings_json,image_file,template_file,template_meta_json) VALUES(?,?,?,?,?,?,?,?)').run(id,title,now,now,JSON.stringify(settings),imageFile,template?.name||null,template?JSON.stringify(template.meta):null);
   excess=db.prepare('SELECT id,image_file,template_file FROM projects ORDER BY updated_at DESC LIMIT -1 OFFSET 100').all();for(const row of excess)db.prepare('DELETE FROM projects WHERE id=?').run(row.id);db.exec('COMMIT')}
  catch(error){try{db.exec('ROLLBACK')}catch{}await removeImage(imageFile);await removeAsset(template?.name);throw error}
  for(const row of excess){await removeImage(row.image_file).catch(()=>{});await removeAsset(row.template_file).catch(()=>{})}
  return send(res,201,{item:publicProject(getRow(id),true)});
 }
 const templateMatch=url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})\/template$/i);
 if(templateMatch&&req.method==='GET'){const row=getRow(templateMatch[1]);if(!row)return send(res,404,{error:'Proje bulunamadı.'});if(!row.template_file)return send(res,404,{error:'Projede kayıtlı şablon yok.'});const name=path.basename(row.template_file);if(name!==row.template_file)return send(res,404,{error:'Şablon bulunamadı.'});const bytes=await fs.readFile(path.join(ASSET_DIR,name)).catch(error=>{if(error.code==='ENOENT')return null;throw error});return bytes?sendBuffer(res,200,'application/octet-stream',bytes):send(res,404,{error:'Şablon dosyası bulunamadı.'})}
 const imageMatch=url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})\/image$/i);
 if(imageMatch&&req.method==='GET'){const row=getRow(imageMatch[1]);if(!row)return send(res,404,{error:'Proje bulunamadı.'});if(!row.image_file)return send(res,404,{error:'Projede kayıtlı görsel yok.'});const name=path.basename(row.image_file);if(name!==row.image_file)return send(res,404,{error:'Görsel bulunamadı.'});const bytes=await fs.readFile(path.join(ASSET_DIR,name)).catch(error=>{if(error.code==='ENOENT')return null;throw error});return bytes?sendBuffer(res,200,'image/jpeg',bytes):send(res,404,{error:'Görsel dosyası bulunamadı.'})}
 const match=url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})$/i);
 if(match&&req.method==='GET'){const row=getRow(match[1]);return row?send(res,200,{item:publicProject(row,true)}):send(res,404,{error:'Proje bulunamadı.'})}
 if(match&&req.method==='PUT'){
  const data=await bodyJson(req),row=getRow(match[1]);if(!row)return send(res,404,{error:'Proje bulunamadı.'});
  const title=data.title===undefined?row.title:validTitle(data.title),settings=data.settings===undefined?JSON.parse(row.settings_json):cleanSettings(data.settings);let imageFile=row.image_file,newImage=null,templateFile=row.template_file,newTemplate=null,templateMeta=row.template_meta_json;
  try{
   if(data.imageData){newImage=await saveImage(data.imageData);imageFile=newImage}else if(data.imageData===null)imageFile=null;
   if(data.templateData){newTemplate=await saveTemplate(data.templateData,data.templateMeta);templateFile=newTemplate.name;templateMeta=JSON.stringify(newTemplate.meta)}else if(data.templateData===null){templateFile=null;templateMeta=null}
   db.prepare('UPDATE projects SET title=?,updated_at=?,settings_json=?,image_file=?,template_file=?,template_meta_json=? WHERE id=?').run(title,new Date().toISOString(),JSON.stringify(settings),imageFile,templateFile,templateMeta,match[1])
  }catch(error){await removeImage(newImage);await removeAsset(newTemplate?.name);throw error}
  if(row.image_file&&row.image_file!==imageFile)await removeImage(row.image_file).catch(()=>{});
  if(row.template_file&&row.template_file!==templateFile)await removeAsset(row.template_file).catch(()=>{});
  return send(res,200,{item:publicProject(getRow(match[1]),true)});
 }
 if(match&&req.method==='DELETE'){const row=getRow(match[1]);if(!row)return send(res,404,{error:'Proje bulunamadı.'});db.prepare('DELETE FROM projects WHERE id=?').run(match[1]);await removeImage(row.image_file).catch(()=>{});await removeAsset(row.template_file).catch(()=>{});return send(res,200,{deleted:true})}
 return send(res,404,{error:'API endpoint bulunamadı.'});
}
async function handler(req,res){
 res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','strict-origin-when-cross-origin');res.setHeader('x-frame-options','DENY');res.setHeader('permissions-policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
 let url;try{url=new URL(req.url,'http://localhost')}catch{return send(res,400,{error:'Geçersiz URL.'})}
 try{if(url.pathname.startsWith('/api/'))return await api(req,res,url);if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,{error:'Method not allowed.'});
  let pathname;try{pathname=decodeURIComponent(url.pathname)}catch{return send(res,400,{error:'Geçersiz dosya yolu.'})}
  if(pathname==='/')pathname='/index.html';if(pathname.split('/').some(part=>part.startsWith('.')&&part!=='.'))return send(res,404,{error:'Dosya bulunamadı.'});
  const file=path.resolve(ROOT,'.'+pathname);if(!file.startsWith(ROOT+path.sep))return send(res,403,{error:'Forbidden'});const stat=await fs.stat(file).catch(()=>null);if(!stat||!stat.isFile())return send(res,404,{error:'Dosya bulunamadı.'});
  const ext=path.extname(file),headers={'content-type':MIME[ext]||'application/octet-stream','cache-control':ext==='.html'?'no-cache':'public, max-age=3600'};
  if(req.method==='HEAD'){res.writeHead(200,headers);return res.end()}
  const content=await fs.readFile(file);headers['content-length']=content.length;res.writeHead(200,headers);res.end(content)
 }catch(error){if(res.headersSent){if(!res.writableEnded)res.end();return}send(res,error.status||500,{error:error.status?error.message:'Sunucu hatası.'})}
}
if(require.main===module){if(HOST!=='127.0.0.1'&&!API_TOKEN){process.stderr.write('Refusing public bind without API_TOKEN. Set API_TOKEN before exposing this service.\n');process.exit(1)}http.createServer(handler).listen(PORT,HOST,()=>process.stdout.write('Colovario API listening on '+HOST+':'+PORT+'\n'))}
module.exports={handler,readStore};
