import test from 'node:test';
import assert from 'node:assert/strict';
import {hostDiagnostics} from '../scripts/host-diagnostics.mjs';
import {networkDiagnostics} from '../scripts/network-diagnostics.mjs';

test('readiness keeps missing observations unverified and never returns raw runtime errors or paths',()=>{
 const report=hostDiagnostics({firmware:{available:false,reason:'secret /home/account/private.pem'},capacity:{error:'token=private'},machines:[]});
 assert.equal(report.checks.find(check=>check.id==='backend').status,'unverified');
 assert.equal(report.checks.find(check=>check.id==='firmware').status,'attention');
 assert.equal(report.checks.find(check=>check.id==='capacity').status,'attention');
 assert.doesNotMatch(JSON.stringify(report),/secret|private|\/home\/account/);
 assert.equal(report.networks.checks.find(check=>check.id==='reachability').status,'unverified');
});

test('Windows WHPX and Linux KVM observations remain distinct from a successful guest boot',()=>{
 for(const [platform,id]of [['win32','whpx'],['linux','kvm']]){
  const report=hostDiagnostics({capabilities:{backend:'direct-qemu'},accelerators:[{id,available:true}]},{platform});
  const acceleration=report.checks.find(check=>check.id==='acceleration');
  assert.equal(acceleration.status,'ready');assert.match(acceleration.nextStep,/Guest boot remains a separate check/);
 }
 const windows=hostDiagnostics({accelerators:[{id:'tcg',available:true}]},{platform:'win32'});
 assert.match(windows.checks.find(check=>check.id==='acceleration').nextStep,/Windows Hypervisor Platform/);
 const linux=hostDiagnostics({accelerators:[{id:'tcg',available:true}]},{platform:'linux'});
 assert.match(linux.checks.find(check=>check.id==='acceleration').nextStep,/KVM device/);
});

test('actual direct inventory display modes produce static-address and shared NAT guidance',()=>{
 const inventory={direct:true,machines:[{id:'vm',networks:['shared:isolated','shared:nat']}],networks:[
  {id:'shared:isolated',mode:'Shared isolated Ethernet - static guest addresses',active:false},
  {id:'shared:nat',mode:'Shared NAT / DHCP',active:true}
 ]};
 const report=networkDiagnostics(inventory,{vmId:'vm'});
 assert.match(report.checks.find(check=>check.id==='network-0-mode').detail,/static guest addresses/);
 assert.equal(report.checks.find(check=>check.id==='network-1-mode').status,'ready');
 assert.equal(report.checks.find(check=>check.id==='reachability').status,'unverified');
 assert.match(report.checks.find(check=>check.id==='routing').detail,/not automatically routed/);
});

test('VM scoping, missing attachments, offline operation and unavailable bridges cannot become success',()=>{
 const vm={id:'vm',networks:['missing'],hardware:{nics:[{network:'Offline'}]}};
 assert.equal(networkDiagnostics({machines:[vm],networks:[]},{vmId:'absent'}).checks[0].status,'attention');
 assert.equal(networkDiagnostics({machines:[vm],networks:[]},{vmId:'vm'}).checks[0].status,'attention');
 const offline=networkDiagnostics({machines:[{id:'vm',networks:['Offline']}],networks:[]},{vmId:'vm'});
 assert.equal(offline.checks[0].id,'offline');assert.equal(offline.checks[0].status,'unverified');
 const bridge=networkDiagnostics({networks:[{id:'bridge',mode:'Bridged LAN - external addressing'}],bridgePrerequisites:{available:false}});
 assert.equal(bridge.checks.find(check=>check.id==='network-0-mode').status,'attention');
});

test('per-VM NAT is not described as a shared LAN and diagnostics never mutate the inventory',()=>{
 const inventory={direct:true,networks:[{id:'Internet (NAT)',mode:'Per-VM user-mode NAT (not a shared LAN)'}]};
 const before=JSON.stringify(inventory),result=networkDiagnostics(inventory);
 assert.match(result.checks.find(check=>check.id==='network-0-mode').detail,/not a shared network/);
 assert.equal(JSON.stringify(inventory),before);
});
