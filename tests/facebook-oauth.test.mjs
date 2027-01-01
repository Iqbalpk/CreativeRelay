import test from 'node:test';
import assert from 'node:assert/strict';
import {completeFacebookConnection} from '../supabase/functions/facebook-callback/oauth.mjs';
import {facebookConnectionMessage} from '../src/facebook.js';
const grants=['pages_show_list','pages_read_engagement','pages_manage_posts'].map(permission=>({permission,status:'granted'}));
const page={id:'42',name:'Test Page',access_token:'mock-page-token',tasks:['CREATE_CONTENT']};
const url=new URL('https://example.test/?code=mock-code');
const fixture=(responses,overrides={})=>{
 const requests=[],saved=[],logs=[];
 const fetcher=async (endpoint,options)=>{requests.push({path:endpoint.pathname,params:Object.fromEntries(endpoint.searchParams),headers:options.headers});assert.ok(responses.length,'unexpected network request');const response=responses.shift();if(response instanceof Error)throw response;return {ok:!response.error,status:response.error?400:200,json:async()=>response};};
 const args={url,client:{rpc:async(name,body)=>{saved.push({name,body});return {error:null};}},ownerId:'mock-owner',setting:name=>'mock-'+name,seal:async token=>'encrypted-'+token,redirectURI:()=> 'https://example.test/callback',fetcher,log:event=>logs.push(event),now:()=>0,...overrides};
 return {args,requests,saved,logs};
};
test('expired/reconnected short token is exchanged, optional business permission does not block page, token encrypted',async()=>{
 const f=fixture([{access_token:'short',expires_in:3600},{access_token:'long',expires_in:5184000},{data:grants},{data:[page]}]);
 assert.equal(await completeFacebookConnection(f.args),'connected');
 assert.equal(f.requests[1].params.grant_type,'fb_exchange_token');
 assert.equal(f.requests[2].headers.Authorization,'Bearer long');
 assert.deepEqual(f.saved[0].body.connections,[{user_id:'mock-owner',page_id:'42',name:'Test Page',token_cipher:'encrypted-mock-page-token',expires_at:'1970-03-02T00:00:00.000Z'}]);
});
test('initial token without expiry can be exchanged safely',async()=>{
 const f=fixture([{access_token:'short'},{access_token:'long',expires_in:5184000},{data:grants},{data:[page]}]);
 assert.equal(await completeFacebookConnection(f.args),'connected');
});
test('already long-lived token skips exchange',async()=>{
 const f=fixture([{access_token:'long',expires_in:5184000},{data:grants},{data:[page]}]);
 assert.equal(await completeFacebookConnection(f.args),'connected'); assert.equal(f.requests.length,3);
});
test('declined publishing permission never saves',async()=>{
 const f=fixture([{access_token:'long',expires_in:5184000},{data:grants.slice(0,2)}]);
 assert.equal(await completeFacebookConnection(f.args),'missing-permissions');assert.equal(f.saved.length,0);
});
test('provider failures log only safe codes, never credentials',async()=>{
 const f=fixture([{error:{code:190,error_subcode:463,message:'mock-code mock-token'}}]);
 assert.equal(await completeFacebookConnection(f.args),'token-exchange-failed');assert.equal(f.saved.length,0);assert.equal(f.logs[0].code,190);assert.ok(!JSON.stringify(f.logs).includes('mock-'));
});
test('no publishable page does not save or delete old connection',async()=>{
 const f=fixture([{access_token:'long',expires_in:5184000},{data:grants},{data:[{...page,tasks:['ANALYZE']}]}]);
 assert.equal(await completeFacebookConnection(f.args),'no-publishable-pages');assert.equal(f.saved.length,0);
});
test('duplicate paginated page is saved only once',async()=>{
 const f=fixture([{access_token:'long',expires_in:5184000},{data:grants},{data:[page],paging:{next:'opaque',cursors:{after:'next'}}},{data:[page]}]);
 assert.equal(await completeFacebookConnection(f.args),'connected');assert.equal(f.saved[0].body.connections.length,1);
});
test('missing expiry after failed exchange cannot save',async()=>{
 const f=fixture([{access_token:'short'},{error:{code:190}}]);
 assert.equal(await completeFacebookConnection(f.args),'token-exchange-failed');assert.equal(f.saved.length,0);
});
test('Facebook message reports specific error without rendering unknown text',()=>{assert.match(facebookConnectionMessage('missing-permissions'),/permissions/);assert.equal(facebookConnectionMessage('secret-token'),'Facebook connection failed. Try connecting again.');});
