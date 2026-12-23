// Curated release discovery. URLs and filenames never come from API callers.
export const distributions=['ubuntu','mint','fedora','freebsd'];
const hosts=new Set(['changelogs.ubuntu.com','cloud-images.ubuntu.com','releases.ubuntu.com','mirrors.kernel.org','mirrors.edge.kernel.org','fedoraproject.org','dl.fedoraproject.org','download.freebsd.org']);
export function trustedUrl(value){
 const url=new URL(value);
 if(url.protocol!=='https:'||url.username||url.password||url.port||!hosts.has(url.hostname))throw Error('The release source redirected outside the supported HTTPS mirrors.');
 return url;
}
export async function sourceResponse(value,{signal,fetchImpl=fetch}={}){
 let url=trustedUrl(value);
 for(let i=0;i<6;i++){
  const response=await fetchImpl(url,{signal,redirect:'manual'});
  if([301,302,303,307,308].includes(response.status)){
   await response.body?.cancel();url=trustedUrl(new URL(response.headers.get('location'),url));continue;
  }
  if(!response.ok){await response.body?.cancel();throw Error(`Release server returned HTTP ${response.status}`);}
  return response;
 }
 throw Error('Too many release mirror redirects');
}
export async function sourceText(url,fetchImpl=fetch){
 const response=await sourceResponse(url,{signal:AbortSignal.timeout(20000),fetchImpl});
 let text='';const decoder=new TextDecoder();
 for await(const chunk of response.body){if(text.length+chunk.length>4*1024*1024)throw Error('Release metadata exceeded its size limit');text+=decoder.decode(chunk,{stream:true});}
 return text+decoder.decode();
}
const compare=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
function versions(html){return [...new Set([...html.matchAll(/href=["'](\d+\.\d+(?:\.\d+)*)\/["']/g)].map(m=>m[1]))].sort(compare).reverse();}
export function checksums(text){
 const rows=[];
 for(const line of text.split(/\r?\n/)){
  let match=line.match(/^([a-f0-9]{64})\s+\*?([A-Za-z0-9._-]+\.iso)$/i);
  if(match)rows.push({sha256:match[1].toLowerCase(),filename:match[2]});
  match=line.match(/^SHA256 \(([A-Za-z0-9._-]+\.iso)\) = ([a-f0-9]{64})$/i);
  if(match)rows.push({sha256:match[2].toLowerCase(),filename:match[1]});
 }
 return rows;
}
export function supportedUbuntuLts(metadata){
 const releases=metadata.split(/\r?\n\s*\r?\n/).map(block=>Object.fromEntries(block.split(/\r?\n/).filter(line=>line.indexOf(':')>0).map(line=>{const index=line.indexOf(':');return [line.slice(0,index),line.slice(index+1).trim()]})));
 const release=releases.filter(r=>r.Supported==='1'&&/^[a-z]+$/.test(r.Dist)&&/^\d+\.\d+(?:\.\d+)* LTS$/.test(r.Version)).sort((a,b)=>b.Version.localeCompare(a.Version,undefined,{numeric:true}))[0];
 if(!release)throw Error('No supported Ubuntu LTS found in the official release metadata.');return release;
}
export async function discover(id,text=sourceText){
 if(!distributions.includes(id))throw Error('Choose Ubuntu, Mint, Fedora or FreeBSD');
 if(id==='fedora'){
  const releases=JSON.parse(await text('https://fedoraproject.org/releases.json'));
  const row=releases.filter(r=>/^\d+$/.test(r.version)&&r.arch==='x86_64'&&r.variant==='Workstation'&&/Live.*\.iso$/.test(r.link)&&!/(?:alpha|beta|rawhide|candidate)/i.test(r.link)&&r.link.includes(`/fedora/linux/releases/${r.version}/Workstation/x86_64/iso/`)&&/^[a-f0-9]{64}$/i.test(r.sha256)).sort((a,b)=>compare(b.version,a.version))[0];
  if(!row)throw Error('No stable Fedora Workstation x86-64 ISO found');
  const url=new URL(row.link);if(!['download.fedoraproject.org','dl.fedoraproject.org'].includes(url.hostname))throw Error('Unexpected Fedora mirror');url.hostname='dl.fedoraproject.org';
  trustedUrl(url);return {id,name:'Fedora Workstation',version:row.version,arch:'x86_64',url:url.href,filename:url.pathname.split('/').at(-1),sha256:row.sha256.toLowerCase(),size:Number(row.size)||null,source:'https://fedoraproject.org/releases.json'};
 }
 const base={ubuntu:'https://releases.ubuntu.com/',mint:'https://mirrors.kernel.org/linuxmint/stable/',freebsd:'https://download.freebsd.org/releases/amd64/amd64/ISO-IMAGES/'}[id];
 let releases=versions(await text(base));
 if(id==='ubuntu'){const release=supportedUbuntuLts(await text('https://changelogs.ubuntu.com/meta-release-lts')),series=release.Version.match(/^\d+\.\d+/)[0];releases=releases.filter(version=>version.split('.').slice(0,2).join('.')===series);}
 for(const version of releases.slice(0,8)){
  const directory=base+version+'/';
  const manifest=directory+(id==='ubuntu'?'SHA256SUMS':id==='mint'?'sha256sum.txt':`CHECKSUM.SHA256-FreeBSD-${version}-RELEASE-amd64`);
  let rows;try{rows=checksums(await text(manifest));}catch(error){if(/HTTP 404/.test(error.message))continue;throw error;}
  const row=rows.filter(r=>id==='ubuntu'?/^ubuntu-[\d.]+-desktop-amd64\.iso$/.test(r.filename):id==='mint'?/^linuxmint-[\d.]+-cinnamon-64bit\.iso$/.test(r.filename):r.filename===`FreeBSD-${version}-RELEASE-amd64-disc1.iso`).sort((a,b)=>compare(b.filename,a.filename))[0];
  if(row)return {id,name:{ubuntu:'Ubuntu Desktop',mint:'Linux Mint Cinnamon',freebsd:'FreeBSD'}[id],version,arch:'x86_64',url:directory+row.filename,...row,size:null,source:manifest};
 }
 throw Error('No stable x86-64 installation ISO and SHA-256 manifest found');
}
export async function releaseCatalog(text=sourceText){
 return Promise.all(distributions.map(async id=>{try{return await discover(id,text);}catch(error){return {id,name:{ubuntu:'Ubuntu Desktop',mint:'Linux Mint Cinnamon',fedora:'Fedora Workstation',freebsd:'FreeBSD'}[id],error:error.message};}}));
}
