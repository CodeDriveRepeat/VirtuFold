// dpkg maintainer scripts hold this root-owned /run marker across unpack and
// removal. Check before startup/update state changes. The package guard scans
// existing processes after publishing the marker, covering an earlier start.
import {lstat} from 'node:fs/promises';
export async function assertPackageMaintenanceIdle({platform=process.platform,gate='/run/virtufold-package-maintenance'}={}){
 if(platform!=='linux')return;
 try{await lstat(gate);}catch(error){if(error.code==='ENOENT')return;throw error;}
 throw Error('VirtuFold package installation or removal is in progress. Wait for the package manager to finish; do not remove its maintenance marker.');
}
