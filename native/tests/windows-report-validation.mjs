import assert from 'node:assert/strict';
export function validateWindowsReport(report,id){
 assert.equal(report.id,id);assert.equal(report.secureBoot,true);assert.equal(report.tpmPresent,true);assert.equal(report.tpmReady,true);assert.match(report.tpmSpec,/2\.0/);
 assert.match(report.osCaption,/Windows 11/);assert.equal(report.displayVersion,'26H2');assert.equal(report.desktopExplorerRunning,true);assert.match(report.user??'',/\\VirtuFoldTest$/i);
 assert.equal(report.rdpEnabled,true);assert.equal(report.rdpNlaRequired,true);assert.equal(report.externalHttpsStatus,200);
 assert.ok(Number.isFinite(Date.parse(report.bootTime)));assert.deepEqual(report.errors,[]);
}
