// No provider tokens, codes, state, URLs or personal identifiers are logged.
const requiredPermissions=['pages_show_list','pages_read_engagement','pages_manage_posts'];
const publishingTasks=['CREATE_CONTENT','MANAGE','PROFILE_PLUS_CREATE_CONTENT','PROFILE_PLUS_FULL_CONTROL'];
const validExpiry=value=>typeof value==='number' && Number.isFinite(value) && value>0;
const validToken=value=>typeof value==='string' && value.length>0;
export async function completeFacebookConnection({url,client,ownerId,setting,seal,redirectURI,fetcher=fetch,log=()=>{},now=Date.now}){
 let stage='authorization';
 const finish=(result,metadata={})=>{if(result!=='connected')log({connector:'facebook-callback',stage,result,...metadata});return result;};
 const safeCode=data=>({code:Number.isInteger(data?.error?.code)?data.error.code:undefined,subcode:Number.isInteger(data?.error?.error_subcode)?data.error.error_subcode:undefined});
 const get=async(path,params={},token)=>{
  const endpoint=new URL('https://graph.facebook.com/v24.0/'+path);endpoint.search=new URLSearchParams(params).toString();
  const response=await fetcher(endpoint,{headers:token?{Authorization:'Bearer '+token}:{},redirect:'error',signal:AbortSignal.timeout(30000)});
  let data;try{data=await response.json();}catch{return {ok:false,data:{},status:response.status};}
  return {ok:response.ok&&!data?.error,data,status:response.status};
 };
 try{
  if(url.searchParams.has('error'))return finish('cancelled');
  const code=url.searchParams.get('code');if(!code)return finish('missing-code');
  stage='token-exchange';
  const client_id=setting('FACEBOOK_CLIENT_ID'),client_secret=setting('FACEBOOK_CLIENT_SECRET');
  const initial=await get('oauth/access_token',{client_id,client_secret,redirect_uri:redirectURI(),code});
  if(!initial.ok||!validToken(initial.data?.access_token))return finish('token-exchange-failed',{http:initial.status,...safeCode(initial.data)});
  let token=initial.data;
  // Obtain a long-lived user token before requesting Page tokens. Never invent an expiry.
  if(!validExpiry(token.expires_in)||token.expires_in<30*24*60*60){
   stage='long-lived-token';
   try{
    const extended=await get('oauth/access_token',{grant_type:'fb_exchange_token',client_id,client_secret,fb_exchange_token:token.access_token});
    if(extended.ok&&validToken(extended.data?.access_token)&&validExpiry(extended.data.expires_in))token=extended.data;
    else if(!validExpiry(token.expires_in))return finish('token-exchange-failed',{http:extended.status,...safeCode(extended.data)});
    else log({connector:'facebook-callback',stage,result:'using-valid-original-token',http:extended.status,...safeCode(extended.data)});
   }catch{if(!validExpiry(token.expires_in))return finish('token-exchange-failed');log({connector:'facebook-callback',stage,result:'using-valid-original-token'});}
  }
  if(!validExpiry(token.expires_in))return finish('token-exchange-failed');
  stage='permissions';
  const permissions=await get('me/permissions',{},token.access_token);
  if(!permissions.ok)return finish('permissions-check-failed',{http:permissions.status,...safeCode(permissions.data)});
  if(!requiredPermissions.every(p=>permissions.data?.data?.some(row=>row.permission===p&&row.status==='granted')))return finish('missing-permissions');
  // business_management is optional when the user can list and publish to Pages directly.
  stage='page-list';
  const pages=new Map();let after='';
  for(let i=0;i<20;i++){
   const result=await get('me/accounts',{fields:'id,name,access_token,tasks',limit:'100',...(after?{after}:{})},token.access_token);
   if(!result.ok)return finish('page-list-failed',{http:result.status,...safeCode(result.data)});
   for(const p of result.data?.data||[]){if(/^\d+$/.test(String(p.id))&&typeof p.name==='string'&&validToken(p.access_token)&&Array.isArray(p.tasks)&&p.tasks.some(t=>publishingTasks.includes(t)))pages.set(String(p.id),p);}
   if(!result.data?.paging?.next)break;
   const next=result.data.paging.cursors?.after;if(!next||next===after||i===19)return finish('too-many-pages');after=next;
  }
  if(!pages.size)return finish('no-publishable-pages');
  stage='save';
  // Keep the existing conservative reconnection expiry; never extend it without Meta's response.
  const expires_at=new Date(now()+token.expires_in*1000).toISOString();
  const rows=await Promise.all([...pages.values()].map(async p=>({user_id:ownerId,page_id:String(p.id),name:p.name,token_cipher:await seal(p.access_token),expires_at})));
  const {error:save}=await client.rpc('replace_facebook_connections',{owner_id:ownerId,connections:rows});
  if(save)return finish('save-failed',{databaseCode:/^[A-Z0-9]{5}$/.test(save.code||'')?save.code:undefined});
  return 'connected';
 }catch{return finish(stage==='permissions'?'permissions-check-failed':stage==='page-list'?'page-list-failed':stage==='save'?'save-failed':stage==='token-exchange'||stage==='long-lived-token'?'token-exchange-failed':'connection-failed');}
}
