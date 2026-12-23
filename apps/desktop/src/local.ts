// Native launchers pass the local service capability in the URL fragment.
const viewer=/^\/console\/[a-f0-9-]{36}$/.test(location.pathname);
const credentialName=viewer?'virtufold-console-key':'virtufold-key';
const fragment = location.hash.slice(1);
if (/^[a-f0-9]{64}$/.test(fragment)) {
  sessionStorage.setItem(credentialName,fragment);
  history.replaceState(null,"",location.pathname);
}
export function localCredential(){return sessionStorage.getItem(credentialName)??'';}
let replaySupported=false;
const replayRoute=/^\/api\/(?:persistent-vms(?:\/[a-f0-9-]{36}\/(?:start|shutdown|reboot|console|configure|rdp|mount|eject|remove))?|host\/(?:network|remove-network|vnet|remove-vnet|subnet|remove-subnet|disk|attach|detach|remove-disk|nic|update-nic|remove-nic|attach-nic|detach-nic))$/;
export async function apiFetch(url:string,options:RequestInit={}){
 const key=localCredential();
 const headers=new Headers(options.headers);
 if(key)headers.set('X-VirtuFold-Key',key);
 const method=(options.method??'GET').toUpperCase();
 const replayable=method==='POST'&&replaySupported&&replayRoute.test(url)&&typeof options.body==='string';
 if(replayable)headers.set('X-VirtuFold-Request',crypto.randomUUID());
 const request={...options,headers};
 for(let attempt=0;attempt<2;attempt++){
  try{
   const response=await fetch(url,request);
   if(url==='/api/session')replaySupported=response.ok&&response.headers.get('X-VirtuFold-Replay')==='native-resources-v1';
   if(response.status===403&&key){
    const body=await response.clone().json().catch(()=>({}));
    if(['Open VirtuFold with a valid launch or viewing link.','Invalid session','Invalid request token'].includes(body.error))throw Error(viewer?'This viewing link is no longer authorized. Ask the host for a new private viewing link.':'This VirtuFold session is no longer authorized. Reopen VirtuFold from its application shortcut and use the newly opened tab.');
   }
   return response;
  }catch(error){
   if(options.signal?.aborted||!(error instanceof TypeError))throw error;
   if(attempt===0&&(method==='GET'||replayable))continue;
   throw Error('Cannot reach VirtuFold at '+location.host+'. Reopen VirtuFold from its application shortcut, then refresh the inventory before retrying. '+(method==='POST'?'The change may already have completed; check for the resource before creating it again.':'Your form entries are retained.'));
  }
 }
 throw Error('VirtuFold connection failed.');
}
