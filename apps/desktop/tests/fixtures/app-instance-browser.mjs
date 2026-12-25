// Isolated manager integration tests; capture browser launches without a desktop.
import os from 'node:os';
import childProcess from 'node:child_process';
import {promisify} from 'node:util';
import {syncBuiltinESMExports} from 'node:module';
if(!process.env.VIRTUFOLD_TEST_HOME)throw Error('An isolated home is required');
os.homedir=()=>process.env.VIRTUFOLD_TEST_HOME;
const original=childProcess.execFile;
const intercepted=(...args)=>original(...args);
intercepted[promisify.custom]=async(binary,args,options)=>{
 if(['rundll32','open','xdg-open'].includes(binary)){process.send?.({launchUrl:args[binary==='rundll32'?1:0]});return {stdout:'',stderr:''};}
 return promisify(original)(binary,args,options);
};
childProcess.execFile=intercepted;syncBuiltinESMExports();
