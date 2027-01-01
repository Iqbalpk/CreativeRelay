import {createClient} from 'npm:@supabase/supabase-js@2';
export const db = () => createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
export function setting(name:string) { const value=Deno.env.get(name)?.trim(); if(!value)throw Error('Missing Facebook server setting'); return value; }
export async function hash(value:string) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join(''); }
export async function seal(token:string) {
 const key=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',new TextEncoder().encode('CreativeRelay Facebook:'+setting('FACEBOOK_CLIENT_SECRET'))),{name:'AES-GCM'},false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(token)));
 const base=(bytes:Uint8Array)=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
 return base(iv)+'.'+base(cipher);
}
export async function graph(path:string,token:string) {
 const url=new URL('https://graph.facebook.com/v24.0/'+path);
 const res=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)}),data=await res.json();
 if(!res.ok||data.error)throw Error('Facebook request failed. Check Page access and reconnect.');
 return data;
}
export function redirectURI() {
 const uri=setting('FACEBOOK_REDIRECT_URI');
 if(uri!==setting('SUPABASE_URL')+'/functions/v1/facebook-callback')throw Error('Incorrect Facebook callback setting');
 return uri;
}

