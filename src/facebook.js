// The callback can return in the same tab or in a popup whose opener Facebook severed.
export const facebookConnectionMessages={
 connected:'Facebook authorized. Select your Page in Channels.',
 'invalid-state':'Facebook sign-in was invalid. Start a new connection.',
 'expired-state':'Facebook sign-in timed out. Tap Connect Facebook Page and try again.',
 cancelled:'Facebook authorization was cancelled. Connect again and approve Page access.',
 'missing-code':'Facebook did not return authorization. Connect again.',
 'token-exchange-failed':'Facebook could not renew the authorization. Connect again; if it still fails, check Meta app settings.',
 'missing-permissions':'Facebook Page permissions were not granted. Connect again and approve Page access, read and publishing permissions.',
 'permissions-check-failed':'Facebook could not check Page permissions. Try reconnecting.',
 'page-list-failed':'Facebook could not load your Pages. Check your Page access and reconnect.',
 'no-publishable-pages':'No Facebook Page with publishing access was returned. Check your Page role and select it during authorization.',
 'too-many-pages':'Facebook could not finish loading Pages. Try reconnecting.',
 'save-failed':'Facebook authorized, but saving the connection failed. Try again.',
 'connection-failed':'Facebook connection failed. Please reconnect.'
};
export function facebookConnectionMessage(result){return Object.hasOwn(facebookConnectionMessages,result)?facebookConnectionMessages[result]:'Facebook connection failed. Try connecting again.';}
export function installFacebook({getCloud,getUser,getView,toast}) {
 let popup=null,flight=null,refreshId=0;
 async function request(body){const user=getUser(),cloud=getCloud();if(!cloud||!user||user.id==='local')throw Error('Sign in to a cloud account first.');const {data,error}=await cloud.functions.invoke('facebook',{body});if(getUser()?.id!==user.id)throw Error('Your account changed.');if(error){let message='Facebook connection request failed.';try{message=(await error.context.json()).error||message;}catch{}throw Error(message);}if(data?.error)throw Error(data.error);return data;}
 async function refresh(panel){const id=++refreshId;try{const result=await request({action:'status'});if(!panel.isConnected||id!==refreshId)return;const select=panel.querySelector('select');select.replaceChildren(new Option('Select your Page',''));for(const page of result.pages||[])select.add(new Option(page.name,page.page_id));select.value=result.pageId||'';panel.querySelector('[data-status]').textContent=result.connected&&select.selectedOptions[0]?'Connected: '+select.selectedOptions[0].textContent:result.pages?.length?'Choose the Page to connect.':result.expired?'Facebook authorization expired. Reconnect your Page.':'Not connected';panel.querySelector('[data-connect]').textContent=result.expired?'Reconnect Facebook Page':'Connect Facebook Page';panel.querySelector('[data-disconnect]').disabled=!result.pages?.length;}catch(e){if(panel.isConnected&&id===refreshId)panel.querySelector('[data-status]').textContent=e.message;}}
 const refreshVisible=()=>{const panel=document.querySelector('#facebook-channel');if(panel&&document.visibilityState!=='hidden')void refresh(panel);};
 function mount(){if(getView()!=='Channels'||document.querySelector('#facebook-channel'))return;const content=document.querySelector('#content');if(!content)return;const panel=document.createElement('section');panel.id='facebook-channel';panel.className='card';panel.innerHTML='<h2>Facebook Page</h2><p data-status class="status">Checking account…</p><p class="muted">Publish to your Facebook Page. Text, JPG/PNG images and MP4 videos up to 12 MB.</p><label>Publishing Page<select aria-label="Facebook Page"><option value="">Select your Page</option></select></label><div class="row"><button data-connect>Connect Facebook Page</button><button class="secondary" data-disconnect disabled>Disconnect</button></div>';(content.querySelector('.library')||content).append(panel);
 const button=panel.querySelector('[data-connect]');
 button.onclick=async()=>{if(flight)return;const attempt=window.open('about:blank','creativerelay-facebook','width=650,height=760');popup=attempt;flight={};button.disabled=true;
 try{const result=await request({action:'connect'}),url=new URL(result.url);if(url.origin!=='https://www.facebook.com'||!url.pathname.endsWith('/dialog/oauth'))throw Error('Unexpected connection URL.');
 // Safari and installed iPhone web apps may block popups. In that case OAuth can complete in this tab.
 if(attempt&&!attempt.closed)attempt.location.href=url.href;else window.location.assign(url.href);
 }catch(e){attempt?.close();if(popup===attempt)popup=null;toast(e.message);}finally{flight=null;if(panel.isConnected)button.disabled=false;}};
 panel.querySelector('select').onchange=async e=>{if(!e.target.value)return;try{await request({action:'select',pageId:e.target.value});await refresh(panel);}catch(error){toast(error.message);await refresh(panel);}};
 panel.querySelector('[data-disconnect]').onclick=async()=>{try{await request({action:'disconnect'});await refresh(panel);}catch(e){toast(e.message);}};
 void refresh(panel);
 }
 window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==popup||e.data?.type!=='creativerelay-facebook')return;popup?.close();popup=null;toast(facebookConnectionMessage(e.data.result));refreshVisible();});
 window.addEventListener('focus',refreshVisible);
 document.addEventListener('visibilitychange',refreshVisible);
 const url=new URL(location.href),result=url.searchParams.get('facebook');if(result){url.searchParams.delete('facebook');history.replaceState(null,'',url.href);if(window.opener){window.opener.postMessage({type:'creativerelay-facebook',result},location.origin);window.close();}setTimeout(()=>{toast(facebookConnectionMessage(result));refreshVisible();},800);}
 new MutationObserver(mount).observe(document.querySelector('#app'),{childList:true,subtree:true});mount();
}
