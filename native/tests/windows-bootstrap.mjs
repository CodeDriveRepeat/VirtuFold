// Test-only Windows specialize command. Locate the exact owned setup medium;
// register reporting before login, without depending on firmware OEM strings.
export function windowsBootstrap(id,reportUri){
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))throw Error('Invalid acceptance identity');
 const uri=new URL(reportUri);
 if(uri.protocol!=='http:'||uri.hostname!=='10.0.2.2'||!uri.port||!/^\/[a-f0-9]{64}$/.test(uri.pathname)||uri.search||uri.hash||uri.username||uri.password)throw Error('Invalid private acceptance callback');
 const script=`$ErrorActionPreference='Stop';$m=@(Get-PSDrive -PSProvider FileSystem|Where-Object{try{(Get-Content -LiteralPath (Join-Path $_.Root 'virtufold-test-media.json') -Raw|ConvertFrom-Json).id -eq '${id}'}catch{$false}});if($m.Count -ne 1){throw 'Expected one owned acceptance medium'};&(Join-Path $m[0].Root 'guest-report.ps1') -TestId '${id}' -ReportUri '${uri.href}' -Bootstrap -RegisterOnly`;
 const fileName=id+'.ps1';
 const launcher=`& (Get-PSDrive -PSProvider FileSystem|%{$p=$_.Root+'${fileName}';if(Test-Path -LiteralPath $p){$p}})`;
 const command=`%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "${launcher}"`;
 // Microsoft-Windows-Deployment/RunSynchronousCommand/Path is at most 259
 // characters, unlike Shell-Setup's longer FirstLogonCommands setting.
 if(command.length>259)throw Error('Acceptance bootstrap exceeds Windows specialize command bound');
 return {script,fileName,launcher,command,xml:command.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')};
}
