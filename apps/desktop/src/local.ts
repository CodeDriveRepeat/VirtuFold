// Native launchers pass the local service capability in the URL fragment.
const viewer=/^\/console\/[a-f0-9-]{36}$/.test(location.pathname);
const credentialName=viewer?'virtufold-console-key':'virtufold-key';
const fragment = location.hash.slice(1);
if (/^[a-f0-9]{64}$/.test(fragment)) {
  sessionStorage.setItem(credentialName,fragment);
  history.replaceState(null,"",location.pathname);
}
export function localCredential(){return sessionStorage.getItem(credentialName)??'';}
export function apiFetch(url:string,options:RequestInit={}){
 const key=localCredential();
 return fetch(url,key?{...options,headers:{...options.headers,"X-VirtuFold-Key":key}}:options);
}
