import {sourceText,supportedUbuntuLts} from './os-catalog.mjs';
import {cloudImageSource} from './cloud-images.mjs';
export const ltsMetadata='https://changelogs.ubuntu.com/meta-release-lts';
export async function ubuntuLts(text=sourceText){
 const release=supportedUbuntuLts(await text(ltsMetadata));
 const base='https://cloud-images.ubuntu.com/minimal/releases/'+release.Dist+'/';
 const builds=[...new Set([...(await text(base)).matchAll(/href=["'](release-\d{8})\/["']/g)].map(match=>match[1]))].sort().reverse();
 if(!builds.length)throw Error('No released Ubuntu LTS minimal image builds found.');
 const directory=base+builds[0]+'/',version=release.Version.match(/^\d+\.\d+/)[0],filename=`ubuntu-${version}-minimal-cloudimg-amd64.img`,manifest=await text(directory+'SHA256SUMS');
 const row=manifest.split(/\r?\n/).map(line=>line.match(/^([a-f0-9]{64})\s+\*?([^\s]+)$/i)).find(match=>match?.[2]===filename);
 if(!row)throw Error('The latest Ubuntu LTS build has no amd64 image checksum.');
 const sha256=row[1].toLowerCase(),url=cloudImageSource(directory+filename,sha256);
 return {name:'Ubuntu '+release.Version,version:release.Version,build:builds[0],url,sha256,source:directory+'SHA256SUMS'};
}
