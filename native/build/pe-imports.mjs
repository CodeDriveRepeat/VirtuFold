// Standard PE import directory reader for runtime dependency staging.
export function peImports(buffer){
 const pe=buffer.readUInt32LE(0x3c);
 if(buffer.toString('ascii',pe,pe+4)!=='PE\0\0')throw Error('Not a PE executable');
 const coff=pe+4,optional=coff+20,magic=buffer.readUInt16LE(optional);
 if(![0x10b,0x20b].includes(magic))throw Error('Unsupported PE optional header');
 const count=buffer.readUInt16LE(coff+2),sections=optional+buffer.readUInt16LE(coff+16);
 const directory=optional+(magic===0x20b?112:96),names=new Set();
 function offset(rva){
  for(let i=0;i<count;i++){
   const section=sections+i*40,start=buffer.readUInt32LE(section+12),rawSize=buffer.readUInt32LE(section+16),raw=buffer.readUInt32LE(section+20);
   if(rva>=start&&rva-start<rawSize){const value=raw+rva-start;if(value>=buffer.length)break;return value;}
  }
  throw Error('Invalid PE import address');
 }
 function name(rva){
  const start=offset(rva),end=buffer.indexOf(0,start);if(end<start||end-start>255)throw Error('Invalid PE dependency name');
  const value=buffer.toString('ascii',start,end);if(!/^[A-Za-z0-9_.+-]+\.(dll|drv)$/i.test(value))throw Error('Invalid PE dependency name: '+JSON.stringify(value));names.add(value);
 }
 const imports=buffer.readUInt32LE(directory+8);
 if(imports){
  let position=offset(imports);
  for(let i=0;i<4096;i++,position+=20){const rva=buffer.readUInt32LE(position+12);if(!rva)break;name(rva);if(i===4095)throw Error('Too many PE imports');}
 }
 const entries=buffer.readUInt32LE(optional+(magic===0x20b?108:92));
 if(entries>13){
  const delayed=buffer.readUInt32LE(directory+13*8);
  if(delayed){
   let position=offset(delayed);
   for(let i=0;i<4096;i++,position+=32){const rva=buffer.readUInt32LE(position+4);if(!rva)break;if(!(buffer.readUInt32LE(position)&1))throw Error('Unsupported legacy delayed import address');name(rva);if(i===4095)throw Error('Too many delayed PE imports');}
  }
 }
 return [...names];
}
