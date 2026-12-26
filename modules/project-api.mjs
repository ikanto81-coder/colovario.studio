export function createProjectApi(requestToken){
 let token=sessionStorage.getItem('colovario-api-token')||'';
 async function send(path,options={}){
  const request=()=>fetch(path,{...options,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...(options.headers||{})}});
  let response=await request();
  if(response.status===401){
   const next=await requestToken();
   if(!next)throw new Error('API erişimi iptal edildi.');
   token=next;sessionStorage.setItem('colovario-api-token',token);response=await request();
  }
  if(!response.ok)throw new Error('API '+response.status);
  return response;
 }
 async function request(path,options={}){return (await send(path,options)).json()}
 async function requestBlob(path,options={}){return (await send(path,options)).blob()}
 function clearToken(){token='';sessionStorage.removeItem('colovario-api-token')}
 return {request,requestBlob,clearToken};
}
