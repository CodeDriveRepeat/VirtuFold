import assert from 'node:assert/strict';
const u16=value=>{const bytes=Buffer.alloc(2);bytes.writeUInt16BE(value);return bytes;};
const u32=value=>{const bytes=Buffer.alloc(4);bytes.writeUInt32BE(value);return bytes;};
export function storagePrimaryCommand(){
 // TPM_RS_PW, empty authorization on a fresh disposable owner hierarchy.
 const auth=Buffer.concat([u32(0x40000009),u16(0),Buffer.from([0]),u16(0)]);
 // Standard restricted RSA-2048 storage primary, SHA-256, AES-128-CFB.
 const publicArea=Buffer.concat([u16(1),u16(0xb),u32(0x30072),u16(0),u16(6),u16(128),u16(0x43),u16(0x10),u16(2048),u32(0),u16(0)]);
 const body=Buffer.concat([u32(0x40000001),u32(auth.length),auth,u16(4),u16(0),u16(0),u16(publicArea.length),publicArea,u16(0),u32(0)]);
 return Buffer.concat([u16(0x8002),u32(body.length+10),u32(0x131),body]);
}
export function storagePrimaryPublic(response){
 assert.equal(response.readUInt16BE(0),0x8002);assert.equal(response.readUInt32BE(6),0);assert.equal(response.readUInt32BE(2),response.length);
 const size=response.readUInt16BE(18);assert.ok(size>256&&size+20<=response.length);return response.subarray(20,20+size);
}
