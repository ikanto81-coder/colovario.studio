'use strict';
const http=require('node:http');
const fs=require('node:fs/promises');
const fsSync=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const ROOT=__dirname,DATA_DIR=path.join(ROOT,'.data'),DB_PATH=path.join(DATA_DIR,'colovario.sqlite'),ASSET_DIR=path.join(DATA_DIR,'assets'),LEGACY_DATA=path.join(DATA_DIR,'projects.json');
const PORT=Number(process.env.PORT)||3000,HOST=process.env.HOST||'127.0.0.1',API_TOKEN=process.env.API_TOKEN||'',MAX_BODY=4*1024*1024;
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
fsSync.mkdirSync(DATA_DIR,{recursive:true});fsSync.mkdirSync(ASSET_DIR,{recursive:true});
const db=new DatabaseSync(DB_PATH);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,title TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,settings_json TEXT NOT NULL,image_file TEXT);
CREATE INDEX IF NOT EXISTS projects_updated_at_idx ON projects(updated_at DESC);`);
function cleanSettings(raw){
 raw=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
 return {canvasSize:/^(30x40|40x50|50x65|60x80)$/.test(raw.canvasSize)?raw.canvasSize:'40x50',fitMode:raw.fitMode==='contain'?'contain':'cover',
 cropX:Number.isFinite(Number(raw.cropX))?Math.max(0,Math.min(100,Number(raw.cropX))):50,cropY:Number.isFinite(Number(raw.cropY))?Math.max(0,Math.min(100,Number(raw.cropY))):50,
 zoom:Number.isFinite(Number(raw.zoom))?Math.max(100,Math.min(200,Number(raw.zoom))):100,
 colorCount:Number.isInteger(raw.colorCount)?Math.max(4,Math.min(30,raw.colorCount)):12,minAreaMm2:Number.isFinite(raw.minAreaMm2)?Math.max(1,Math.min(25,raw.minAreaMm2)):3,
 lineWidth:[.12,.18,.25].includes(Number(raw.lineWidth))?Number(raw.lineWidth):.18,
 imageWidth:Number.isInteger(raw.imageWidth)?Math.max(0,Math.min(1200,raw.imageWidth)):0,imageHeight:Number.isInteger(raw.imageHeight)?Math.max(0,Math.min(1200,raw.imageHeight)):0};
}
function fromRow(row){return row?{id:row.id,title:row.title,createdAt:row.created_at,updatedAt:row.updated_at,settings:JSON.parse(row.settings_json),hasImage:Boolean(row.image_file),imageFile:row.image_file||null}:null}
function publicProject(row){const item=fromRow(row);if(item)delete item.imageFile;return item}
function getRow(id){return db.prepare('SELECT * FROM projects WHERE id=?').get(id)||null}
function readStore(){return db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all().map(fromRow)}
function migrateLegacy(){
 if(!fsSync.existsSync(LEGACY_DATA))return;
 let legacy=[];try{const parsed=JSON.parse(fsSync.readFileSync(LEGACY_DATA,'utf8'));if(Array.isArray(parsed))legacy=parsed}catch(error){process.stderr.write('Legacy project migration skipped: '+error.message+'\n');return}
 const insert=db.prepare('INSERT OR IGNORE INTO projects(id,title,created_at,updated_at,settings_json,image_file) VALUES(?,?,?,?,?,?)');db.exec('BEGIN IMMEDIATE');
 try{for(const item of legacy){if(!item||typeof item.id!=='string'||typeof item.title!=='string')continue;insert.run(item.id,item.title,item.createdAt||new Date().toISOString(),item.updatedAt||new Date().toISOString(),JSON.stringify(cleanSettings(item.settings)),null)}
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
function send(res,status,data){if(res.headersSent){if(!res.writableEnded)res.end();return}const body=JSON.stringify(data);res.writeHead(status,{'content-type':'application/json; charset=utf-8','content-length':Buffer.byteLength(body),'cache-control':'no-store','x-content-type-options':'nosniff'});res.end(body)}
function sendBuffer(res,status,type,buffer){if(res.headersSent){if(!res.writableEnded)res.end();return}res.writeHead(status,{'content-type':type,'content-length':buffer.length,'cache-control':'private, no-store','x-content-type-options':'nosniff'});res.end(buffer)}
async function bodyJson(req){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY)throw Object.assign(new Error('İstek gövdesi çok büyük.'),{status:413});chunks.push(chunk)}try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}catch{throw Object.assign(new Error('Geçersiz JSON.'),{status:400})}}
function validTitle(value){const title=String(value||'').trim();if(!title||title.length>80)throw Object.assign(new Error('Proje adı 1–80 karakter olmalı.'),{status:422});return title}
async function api(req,res,url){
 if(req.method==='GET'&&url.pathname==='/api/health')return send(res,200,{ok:true,service:'colovario-api',version:'0.3.0',storage:'sqlite'});
 if(API_TOKEN&&req.headers.authorization!=='Bearer '+API_TOKEN)return send(res,401,{error:'Unauthorized'});
 if(req.method==='GET'&&url.pathname==='/api/projects'){const items=db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all().map(publicProject);return send(res,200,{items,count:items.length})}
 if(req.method==='POST'&&url.pathname==='/api/projects'){
  const data=await bodyJson(req),title=validTitle(data.title),settings=cleanSettings(data.settings),now=new Date().toISOString(),id=crypto.randomUUID(),imageFile=data.imageData?await saveImage(data.imageData):null;let excess=[];
  try{db.exec('BEGIN IMMEDIATE');db.prepare('INSERT INTO projects(id,title,created_at,updated_at,settings_json,image_file) VALUES(?,?,?,?,?,?)').run(id,title,now,now,JSON.stringify(settings),imageFile);
   excess=db.prepare('SELECT id,image_file FROM projects ORDER BY updated_at DESC LIMIT -1 OFFSET 100').all();for(const row of excess)db.prepare('DELETE FROM projects WHERE id=?').run(row.id);db.exec('COMMIT')}
  catch(error){try{db.exec('ROLLBACK')}catch{}await removeImage(imageFile);throw error}
  for(const row of excess)await removeImage(row.image_file).catch(()=>{});
  return send(res,201,{item:publicProject(getRow(id))});
 }
 const imageMatch=url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})\/image$/i);
 if(imageMatch&&req.method==='GET'){const row=getRow(imageMatch[1]);if(!row)return send(res,404,{error:'Proje bulunamadı.'});if(!row.image_file)return send(res,404,{error:'Projede kayıtlı görsel yok.'});const name=path.basename(row.image_file);if(name!==row.image_file)return send(res,404,{error:'Görsel bulunamadı.'});const bytes=await fs.readFile(path.join(ASSET_DIR,name)).catch(error=>{if(error.code==='ENOENT')return null;throw error});return bytes?sendBuffer(res,200,'image/jpeg',bytes):send(res,404,{error:'Görsel dosyası bulunamadı.'})}
 const match=url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})$/i);
 if(match&&req.method==='GET'){const row=getRow(match[1]);return row?send(res,200,{item:publicProject(row)}):send(res,404,{error:'Proje bulunamadı.'})}
 if(match&&req.method==='PUT'){
  const data=await bodyJson(req),row=getRow(match[1]);if(!row)return send(res,404,{error:'Proje bulunamadı.'});
  const title=data.title===undefined?row.title:validTitle(data.title),settings=data.settings===undefined?JSON.parse(row.settings_json):cleanSettings(data.settings);let imageFile=row.image_file,newImage=null;
  if(data.imageData){newImage=await saveImage(data.imageData);imageFile=newImage}else if(data.imageData===null)imageFile=null;
  try{db.prepare('UPDATE projects SET title=?,updated_at=?,settings_json=?,image_file=? WHERE id=?').run(title,new Date().toISOString(),JSON.stringify(settings),imageFile,match[1])}catch(error){await removeImage(newImage);throw error}
  if(row.image_file&&row.image_file!==imageFile)await removeImage(row.image_file).catch(()=>{});
  return send(res,200,{item:publicProject(getRow(match[1]))});
 }
 if(match&&req.method==='DELETE'){const row=getRow(match[1]);if(!row)return send(res,404,{error:'Proje bulunamadı.'});db.prepare('DELETE FROM projects WHERE id=?').run(match[1]);await removeImage(row.image_file).catch(()=>{});return send(res,200,{deleted:true})}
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
