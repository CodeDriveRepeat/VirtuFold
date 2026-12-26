export function guestTextKeys(text:string):[number,string][];
export function typeGuestText(client:{sendKey:(keysym:number,code:string)=>void},text:string,options?:{signal?:AbortSignal;connected?:()=>boolean;delay?:()=>Promise<void>}):Promise<void>;
