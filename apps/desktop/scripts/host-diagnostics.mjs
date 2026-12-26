import {networkDiagnostics} from './network-diagnostics.mjs';

// Deliberately return authored guidance, never raw command output, paths or tokens.
export function hostDiagnostics(inventory = {}, {platform=process.platform,vmId} = {}) {
 inventory??={};
 const checks=[];
 const add=(id,label,status,detail,nextStep)=>checks.push({id,label,status,detail,nextStep});
 const backend=inventory.capabilities?.backend;
 add('backend','VM backend',backend?'ready':'unverified',backend==='libvirt'?'The Linux libvirt inventory was read.':backend==='direct-qemu'?'The direct QEMU inventory was read.':'The selected VM backend has not provided an inventory.','If inventory is unavailable, check the installed runtime and your account access, then refresh.');
 const accelerators=Array.isArray(inventory.accelerators)?inventory.accelerators:[],hardware=accelerators.some(item=>item.available&&item.id!=='tcg');
 if(hardware)add('acceleration','Hardware acceleration','ready','A hardware accelerator passed the runtime availability probe.','Select the available accelerator for this VM. Guest boot remains a separate check.');
 else if(accelerators.some(item=>item.id==='tcg'&&item.available))add('acceleration','Hardware acceleration','attention','Only software emulation is currently available; guest installation may be slow.',platform==='win32'?'Enable Windows Hypervisor Platform and firmware virtualization, restart Windows, then refresh.':platform==='linux'?'Check firmware virtualization and your access to the KVM device. Use software emulation only when its performance is acceptable.':'Review the supported guest architecture and host acceleration. Apple Silicon currently emulates x86-64 guests.');
 else add('acceleration','Hardware acceleration','unverified',backend==='libvirt'?'Per-VM acceleration is managed by libvirt and has not been verified here.':'No usable accelerator is recorded.',platform==='linux'?'Check the runtime, libvirt/KVM access and firmware virtualization before creating a guest.':'Check the installed runtime and platform virtualization prerequisites before creating a guest.');
 const capacity=inventory.capacity;
 const budget=capacity?.memory?.budgetBytes;
 const disk=capacity?.storage?.budgetBytes;
 const constrained=capacity?.error||capacity?.problems?.length||typeof budget==='number'&&budget<=0||typeof disk==='number'&&disk<=0;
 add('capacity','Host capacity',constrained?'attention':capacity?.memory&&capacity?.storage?'ready':'unverified',constrained?'The capacity check reports a problem or no remaining budget.':capacity?.memory&&capacity?.storage?'Memory and storage budgets were observed after host reserves.':'Memory and storage admission checks have not completed.','Review Host capacity and Minimum host reserve. Creation and startup check capacity again.');
 for(const [id,label,probe,instruction] of [
  ['firmware','UEFI firmware',inventory.firmware,'Install the supported UEFI runtime for UEFI guests, or choose a supported BIOS guest profile.'],
  ['tpm','Virtual TPM',inventory.nativeTpm,'Use a runtime with a supported software TPM for guests that require it. Other guest profiles may not require a TPM.'],
  ['windows11','Windows 11 guest profile',inventory.guestRequirements?.windows11,'Use the supported Windows x64 runtime with verified Secure Boot, TPM and accelerator requirements.']
 ])add(id,label,probe?.available===true?'ready':probe?.available===false?'attention':'unverified',probe?.available===true?'The prerequisite probe reports availability.':probe?.available===false?'This optional guest prerequisite is unavailable.':'This prerequisite has not been probed for the selected backend.',instruction);
 return {checkedAt:new Date().toISOString(),checks,networks:networkDiagnostics(inventory,{vmId})};
}
