// Metadata and HEAD requests only; this never downloads ISO content.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {releaseCatalog,sourceResponse} from '../scripts/os-catalog.mjs';
const root=path.resolve('test-evidence','os-catalog-'+randomUUID());await mkdir(root,{recursive:true});
const releases=await releaseCatalog();
for(const release of releases){
 assert.ok(!release.error,`${release.id}: ${release.error}`);
 const response=await sourceResponse(release.url,{signal:AbortSignal.timeout(30000),fetchImpl:(url,options)=>fetch(url,{...options,method:'HEAD'})});
 assert.equal(response.status,200,release.url);release.checkedUrl=response.url;release.availableBytes=Number(response.headers.get('content-length'))||null;
}
const result={root,checkedAt:new Date().toISOString(),metadataAndHeadOnly:true,releases};
await writeFile(path.join(root,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
