import {db,hash,setting,seal,redirectURI} from '../_shared/facebook.ts';
import {completeFacebookConnection} from './oauth.mjs';
Deno.serve(async req=>{
 const app=new URL('https://iqbalpk.github.io/CreativeRelay/');
 const finish=(value:string)=>{app.searchParams.set('facebook',value);return new Response(null,{status:303,headers:{Location:app.href,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});};
 if(req.method!=='GET')return new Response('GET required',{status:405});
 try{
  const url=new URL(req.url),state=url.searchParams.get('state');if(!state||!/^[a-f0-9]{64}$/.test(state))return finish('invalid-state');
  const client=db(),{data,error}=await client.from('facebook_oauth_states').delete().eq('state_hash',await hash(state)).gt('expires_at',new Date().toISOString()).select('user_id');
  if(error||data?.length!==1)return finish('expired-state');
  const result=await completeFacebookConnection({url,client,ownerId:data[0].user_id,setting,seal,redirectURI,fetcher:fetch,log:(event)=>console.warn(JSON.stringify(event))});
  return finish(result);
 }catch{console.warn('Facebook callback: state or configuration failure');return finish('connection-failed');}
});
