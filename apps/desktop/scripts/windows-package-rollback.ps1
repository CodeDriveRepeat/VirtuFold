param()
$ErrorActionPreference='Stop'
$principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'Run per-user rollback without elevation, as the desktop user.'}
$app=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$temporary=Join-Path ([IO.Path]::GetTempPath()) ('VirtuFold-package-rollback-'+[guid]::NewGuid())
New-Item -ItemType Directory -Path $temporary|Out-Null
$completed=$false
try{
 Copy-Item -LiteralPath (Join-Path $app 'node.exe') -Destination $temporary
 foreach($name in @('owned-lock.mjs','session.mjs','capabilities.mjs','capabilities.json','update-quiescence.mjs','package-maintenance.mjs','update-manifest.mjs','windows-installer-state.mjs','windows-installer-worker.mjs','windows-installer-guard.ps1','windows-installer-controller.ps1')){Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $temporary}
 & (Join-Path $temporary 'windows-installer-controller.ps1') -Action PackageRollback -AppRoot $app -DataHome ([Environment]::GetFolderPath('UserProfile')) -InstallerPid $PID -StateFile (Join-Path $temporary 'request.json')
 if($LASTEXITCODE -ne 0){throw 'Retained package rollback failed. Preserve the sibling setup journal and application folders.'}
 $completed=$true
}finally{if($completed){Remove-Item -LiteralPath $temporary -Recurse -Force -ErrorAction SilentlyContinue}else{Write-Warning ('Retained neutral helper for recovery: '+$temporary)}}
