// Native launchers pass the local service capability in the URL fragment.
const fragment = location.hash.slice(1);
if (/^[a-f0-9]{64}$/.test(fragment)) {
  sessionStorage.setItem("virtufold-key",fragment);
  history.replaceState(null,"",location.pathname);
}
export function apiFetch(url:string,options:RequestInit={}){
 const key=sessionStorage.getItem("virtufold-key");
 return fetch(url,key?{...options,headers:{...options.headers,"X-VirtuFold-Key":key}}:options);
}
