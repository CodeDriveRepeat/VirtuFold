export function guestTextKeys(text){
 if(typeof text!=='string'||!text||text.length>4096)throw Error('Enter between 1 and 4096 characters.');
 const normalized=text.replace(/\r\n?/g,'\n');
 if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(normalized))throw Error('Text contains unsupported control characters.');
 return [...normalized].map(character=>{const point=character.codePointAt(0);if(point>=0xd800&&point<=0xdfff)throw Error('Text contains an invalid Unicode character.');return point===10?[0xff0d,'Enter']:point===9?[0xff09,'Tab']:[point<=255?point:0x01000000+point,'Unidentified'];});
}
export async function typeGuestText(client,text,{signal,connected=()=>true,delay=()=>new Promise(resolve=>setTimeout(resolve,20))}={}){
 const keys=guestTextKeys(text);
 for(const [keysym,code] of keys){signal?.throwIfAborted();if(!connected())throw Error('Console disconnected; text entry stopped.');client.sendKey(keysym,code);await delay();}
}
