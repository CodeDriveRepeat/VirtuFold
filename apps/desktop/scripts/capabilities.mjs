import contracts from './capabilities.json' with {type:'json'};
export {contracts};
export function operationError(outcome,message){
 return Object.assign(Error(message),{outcome});
}
export function requireOperation(capabilities,group,action){
 if(!capabilities.operations[group]?.includes(action))
  throw operationError('unsupported',`Operation ${group}/${action} is unavailable on this backend.`);
}
export function failure(error){
 let detail;
 try{detail=JSON.parse(error.stderr?.trim())}catch{}
 const outcome=error.outcome || detail?.outcome ||
  (error.killed || error.code==='ETIMEDOUT' ? 'timeout' : ['EACCES','EPERM'].includes(error.code) ? 'denied' : 'failed');
 return {...(error.preflight?{preflight:error.preflight}:{}),outcome,error:detail?.error || error.stderr?.trim() || error.message};
}
export const failureStatus={unsupported:405,conflict:409,denied:403,timeout:504,failed:500};
