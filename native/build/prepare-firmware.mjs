// MSVC portability fixes for pinned edk2-stable202611; no signature or
// authenticated-variable policy changes and no disabled compiler diagnostics.
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../../.native-build/edk2-pv/',import.meta.url));
async function replace(name,before,after){
 const file=path.join(root,'OvmfPkg','VirtMmCommunicationDxe',name);
 const text=(await readFile(file,'utf8')).replaceAll('\r\n','\n');
 if(text.includes(after))return;if(!text.includes(before))throw Error('Firmware integration point changed: '+name);
 await writeFile(file,text.replace(before,after));
}
for(const receive of ['TRUE','FALSE'])await replace('VirtMmCommunication.c',
 `VirtMmHwPioTransfer (CommBufferVirtual, BufferSize, ${receive})`,
 `VirtMmHwPioTransfer (CommBufferVirtual, (UINT32)BufferSize, ${receive})`);
// BufferSize has already passed the existing MAX_BUFFER_SIZE check above.
await replace('VirtMmCommunication.c',
 `    DEBUG ((
      DEBUG_ERROR,
      "ERROR: qemu uefi variable service is not available, use \\n"
 #if defined (MDE_CPU_X64)
      "  'qemu-system-x86_64 -device uefi-vars-x64'\\n"
 #elif defined (MDE_CPU_AARCH64)
      "  'qemu-system-aarch64 -device uefi-vars-sysbus'\\n"
 #elif defined (MDE_CPU_RISCV64)
      "  'qemu-system-riscv64 -device uefi-vars-sysbus'\\n"
 #elif defined (MDE_CPU_LOONGARCH64)
      "  'qemu-system-loongarch64 -device uefi-vars-sysbus'\\n"
 #else
      #error unsupported architecture
 #endif
      ));`,
 '    DEBUG ((DEBUG_ERROR, "QEMU UEFI variable service is required; add the matching uefi-vars device.\\n"));');
await replace('QemuMmio.c',
 '  MmioWrite16 (mUefiVarsAddr + UEFI_VARS_REG_CMD_STS, Cmd);',
 '  if (Cmd > MAX_UINT16) {\n    return EFI_INVALID_PARAMETER;\n  }\n  MmioWrite16 (mUefiVarsAddr + UEFI_VARS_REG_CMD_STS, (UINT16)Cmd);');
// A warm reset preserves ordinary RAM. Do not interpret bytes at the SNP
// secrets address as an SVSM descriptor in a guest that has no SEV-SNP.
// Keep the real SNP/SVSM probe intact for guests where the protocol exists.
await replace('Svsm.c','#include <Library/AmdSvsmLib.h>',
 '#include <Library/AmdSvsmLib.h>\n#include <Library/MemEncryptSevLib.h>');
await replace('Svsm.c','  if (!AmdSvsmIsSvsmPresent ()) {',
 '  if (!MemEncryptSevSnpIsEnabled ()) {\n    return FALSE;\n  }\n\n  if (!AmdSvsmIsSvsmPresent ()) {');
await replace('VirtMmCommunication.inf','  AmdSvsmLib\n','  AmdSvsmLib\n  MemEncryptSevLib\n');
const platform=path.join(root,'OvmfPkg','OvmfPkgX64.dsc');
const original=(await readFile(platform,'utf8')).replaceAll('\r\n','\n');
if(!original.includes('OUTPUT_DIRECTORY               = Build/OvmfX64'))throw Error('Firmware output directory definition changed');
await writeFile(path.join(root,'OvmfPkg','VirtuFoldPlain.dsc'),original.replace('OUTPUT_DIRECTORY               = Build/OvmfX64','OUTPUT_DIRECTORY               = Build/VirtuFoldPlain'));
