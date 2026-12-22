// Test-only browser handoff capture. Keep the real native authorization boundary.
import os from 'node:os';
import childProcess from 'node:child_process';
import {promisify} from 'node:util';
import {syncBuiltinESMExports} from 'node:module';
if(!process.env.VIRTUFOLD_TEST_HOME)throw Error('An isolated native test home is required');
os.homedir=()=>process.env.VIRTUFOLD_TEST_HOME;
const original=childProcess.execFile;
const intercepted=(...args)=>original(...args);
intercepted[promisify.custom]=async(binary,args,options)=>{
 if(binary==='rundll32'||binary==='open'){process.send?.({launchUrl:args[binary==='open'?0:1]});return {stdout:'',stderr:''};}
 return promisify(original)(binary,args,options);
};
childProcess.execFile=intercepted;syncBuiltinESMExports();
