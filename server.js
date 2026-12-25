'use strict';
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const ROOT=__dirname;
const DATA=path.join(ROOT,'.data','projects.json');
const PORT=Number(process.env.PORT)||3000;
const HOST=process.env.HOST||'127.0.0.1';
const API_TOKEN=process.env.API_TOKEN||'';
const MAX_BODY=256*1024;
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
let writeQueue=Promise.resolve();
async function readStore(){
 try{const data=JSON.parse(await fs.readFile(DATA,'utf8'));return Array.isArray(data)?data:[]}
 catch(error){if(error.code==='ENOENT')return[];throw error}
}
async function mutateStore(mutator){
 let result;
 writeQueue=writeQueue.catch(()=>{}).then(async()=>{
  const items=await readStore();
  result=await mutator(items);
  await fs.mkdir(path.dirname(DATA),{recursive:true});
  const temp=DATA+'.'+process.pid+'.tmp';
  await fs.writeFile(temp,JSON.stringify(items,null,2));
  await fs.rename(temp,DATA);
 });
 await writeQueue;
 return result;
}
function send(res,status,data){
 const body=JSON.stringify(data);
 res.writeHead(status,{'content-type':'application/json; charset=utf-8','content-length':Buffer.byteLength(body),'cache-control':'no-store','x-content-type-options':'nosniff'});
 res.end(body);
}
async function bodyJson(req){
 let raw='',size=0;
 for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY)throw Object.assign(new Error('İstek gövdesi çok büyük.'),{status:413});raw+=chunk}
 try{return JSON.parse(raw||'{}')}catch{throw Object.assign(new Error('Geçersiz JSON.'),{status:400})}
}
function cleanSettings(raw){
 raw=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
 return {
  canvasSize:/^(30x40|40x50|50x65|60x80)$/.test(raw.canvasSize)?raw.canvasSize:'40x50',
  colorCount:Number.isInteger(raw.colorCount)?Math.max(4,Math.min(30,raw.colorCount)):12,
  minAreaMm2:Number.isFinite(raw.minAreaMm2)?Math.max(1,Math.min(25,raw.minAreaMm2)):3,
  lineWidth:[.12,.18,.25].includes(Number(raw.lineWidth))?Number(raw.lineWidth):.18,
  imageWidth:Number.isInteger(raw.imageWidth)?Math.max(0,Math.min(1200,raw.imageWidth)):0,
  imageHeight:Number.isInteger(raw.imageHeight)?Math.max(0,Math.min(1200,raw.imageHeight)):0
 };
}
async function api(req,res,url){
 if(req.method==='GET'&&url.pathname==='/api/health')return send(res,200,{ok:true,service:'colovario-api',version:'0.2.0',storage:'json-file'});
 if(API_TOKEN&&req.headers.authorization!=='Bearer '+API_TOKEN)return send(res,401,{error:'Unauthorized'});
 if(req.method==='GET'&&url.pathname==='/api/projects'){
  const all=await readStore();
  return send(res,200,{items:all.map(({id,title,updatedAt,settings})=>({id,title,updatedAt,settings})),count:all.length});
 }
 if(req.method==='POST'&&url.pathname==='/api/projects'){
  const data=await bodyJson(req),title=String(data.title||'').trim();
  if(!title||title.length>80)return send(res,422,{error:'Proje adı 1–80 karakter olmalı.'});
  const now=new Date().toISOString();
  const item={id:crypto.randomUUID(),title,createdAt:now,updatedAt:now,settings:cleanSettings(data.settings)};
  await mutateStore(items=>{items.unshift(item);items.splice(100)});
  return send(res,201,{item});
 }
 const match=url.pathname.match(/^\/api\/projects\/([a-f0-9-]{36})$/i);
 if(match&&req.method==='GET'){
  const item=(await readStore()).find(project=>project.id===match[1]);
  return item?send(res,200,{item}):send(res,404,{error:'Proje bulunamadı.'});
 }
 if(match&&req.method==='DELETE'){
  const deleted=await mutateStore(items=>{const index=items.findIndex(project=>project.id===match[1]);if(index<0)return false;items.splice(index,1);return true});
  if(!deleted)return send(res,404,{error:'Proje bulunamadı.'});
  return send(res,200,{deleted:true});
 }
 return send(res,404,{error:'API endpoint bulunamadı.'});
}
async function handler(req,res){
 res.setHeader('x-content-type-options','nosniff');
 res.setHeader('referrer-policy','strict-origin-when-cross-origin');
 res.setHeader('x-frame-options','DENY');
 res.setHeader('permissions-policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
 let url;
 try{url=new URL(req.url,'http://localhost')}catch{return send(res,400,{error:'Geçersiz URL.'})}
 try{
  if(url.pathname.startsWith('/api/'))return await api(req,res,url);
  if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,{error:'Method not allowed.'});
  let pathname=decodeURIComponent(url.pathname);
  if(pathname==='/')pathname='/index.html';
  if(pathname.split('/').some(part=>part.startsWith('.')&&part!=='.'))return send(res,404,{error:'Dosya bulunamadı.'});
  const file=path.resolve(ROOT,'.'+pathname);
  if(!file.startsWith(ROOT+path.sep))return send(res,403,{error:'Forbidden'});
  const stat=await fs.stat(file).catch(()=>null);
  if(!stat||!stat.isFile())return send(res,404,{error:'Dosya bulunamadı.'});
  const ext=path.extname(file);
  res.writeHead(200,{'content-type':MIME[ext]||'application/octet-stream','cache-control':ext==='.html'?'no-cache':'public, max-age=3600'});
  if(req.method==='HEAD')return res.end();
  fs.createReadStream(file).pipe(res);
 }catch(error){send(res,error.status||500,{error:error.status?error.message:'Sunucu hatası.'})}
}
if(require.main===module){
 if(HOST!=='127.0.0.1'&&!API_TOKEN){process.stderr.write('Refusing public bind without API_TOKEN. Set API_TOKEN before exposing this service.\n');process.exit(1)}
 http.createServer(handler).listen(PORT,HOST,()=>process.stdout.write('Colovario API listening on '+HOST+':'+PORT+'\n'));
}
module.exports={handler,readStore};
