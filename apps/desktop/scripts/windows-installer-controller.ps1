param([Parameter(Mandatory=$true)][ValidateSet('Prepare','UninstallPrepare','Commit','Rollback','Release','PackageRollback','BeginRemoval')][string]$Action,[Parameter(Mandatory=$true)][string]$AppRoot,[Parameter(Mandatory=$true)][string]$DataHome,[Parameter(Mandatory=$true)][int]$InstallerPid,[Parameter(Mandatory=$true)][string]$StateFile,[string]$ExpectedManifestSha256,[string]$PayloadBytes='0')
$ErrorActionPreference='Stop'
$principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'Run the per-user installer without elevation, as your normal desktop user.'}
$env:SystemRoot=[Environment]::GetFolderPath('Windows')
$env:PSModulePath=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\Modules'
$env:NODE_OPTIONS=$null;$env:NODE_PATH=$null;$env:USERPROFILE=$DataHome
$node=Join-Path $PSScriptRoot 'node.exe'
function Save-Json($File,$Value){$temporary=$File+'.tmp';[IO.File]::WriteAllText($temporary,($Value|ConvertTo-Json -Depth 10 -Compress),[Text.UTF8Encoding]::new($false));Move-Item -LiteralPath $temporary -Destination $File -Force}
function Read-Status {if(Test-Path -LiteralPath ($StateFile+'.status')){return Get-Content -LiteralPath ($StateFile+'.status') -Raw|ConvertFrom-Json};return $null}
function Start-Worker([string]$Operation){
 $signature=Get-AuthenticodeSignature -LiteralPath $node
 if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'OpenJS Foundation'){throw 'The neutral installer helper Node signature is invalid.'}
 foreach($suffix in @('.status','.command','.message','.stdout','.stderr')){Remove-Item -LiteralPath ($StateFile+$suffix) -Force -ErrorAction SilentlyContinue}
 $parent=Get-CimInstance Win32_Process -Filter "ProcessId = $InstallerPid"
 if(!$parent){throw 'The installer process already stopped.'}
 Save-Json $StateFile @{version=1;operation=$Operation;appRoot=[IO.Path]::GetFullPath($AppRoot);home=[IO.Path]::GetFullPath($DataHome);installerPid=$InstallerPid;installerStart=$parent.CreationDate.ToUniversalTime().Ticks.ToString();expectedManifestSha256=$ExpectedManifestSha256;payloadBytes=$PayloadBytes}
 $arguments=@(('"'+(Join-Path $PSScriptRoot 'windows-installer-worker.mjs')+'"'),('"'+$StateFile+'"'))
 Start-Process -FilePath $node -ArgumentList $arguments -WindowStyle Hidden -RedirectStandardOutput ($StateFile+'.stdout') -RedirectStandardError ($StateFile+'.stderr')|Out-Null
}
function Wait-Status([string[]]$Accepted){
 $deadline=[DateTime]::UtcNow.AddSeconds(90)
 while([DateTime]::UtcNow -lt $deadline){
  $status=Read-Status
  if($status){
   if($status.phase -in $Accepted){
    if($status.phase -notin @('ready','removing')){
     $worker=Get-Process -Id $status.pid -ErrorAction SilentlyContinue
     if($worker -and !$worker.WaitForExit(15000)){throw 'The maintenance helper has not released its lease.'}
    }
    return
   }
   if($status.phase -in @('error','commit-failed')){throw [string]$status.error}
  }
  Start-Sleep -Milliseconds 150
 }
 throw 'The installer maintenance helper did not respond. Preserve the setup journal and rerun setup for recovery.'
}
try{
 if($Action -in @('Prepare','UninstallPrepare','PackageRollback')){
  $status=Read-Status
  if($status -and $status.phase -eq 'ready'){
   if(!(Get-Process -Id $status.pid -ErrorAction SilentlyContinue)){throw 'The prepared maintenance helper stopped; close setup so its transaction can recover.'}
   exit 0
  }
  if($status){$worker=Get-Process -Id $status.pid -ErrorAction SilentlyContinue;if($worker -and !$worker.WaitForExit(15000)){throw 'A previous maintenance attempt is still running.'}}
  Start-Worker $(if($Action -eq 'Prepare'){'install'}elseif($Action -eq 'PackageRollback'){'package-rollback'}else{'uninstall'})
  if($Action -eq 'PackageRollback'){Wait-Status @('released')}else{Wait-Status @('ready')}
 }else{
  $status=Read-Status
  if(!$status){if($Action -in @('Commit','BeginRemoval')){throw 'No prepared installer transaction.'};exit 0}
  $worker=Get-Process -Id $status.pid -ErrorAction SilentlyContinue
  if(!$worker){
   if($Action -eq 'BeginRemoval'){throw 'The prepared uninstall helper stopped; removal refused.'}
   if($Action -eq 'Rollback' -and $status.phase -notin @('released','parent-exited','committed')){Start-Worker 'recover';Wait-Status @('released')}
   elseif($Action -eq 'Commit' -and $status.phase -ne 'committed'){throw 'Installer helper exited before validation.'}
   exit 0
  }
  Save-Json ($StateFile+'.command') @{action=$Action.ToLowerInvariant()}
  Wait-Status $(if($Action -eq 'Commit'){@('committed')}elseif($Action -eq 'BeginRemoval'){@('removing')}else{@('released','parent-exited')})
 }
 exit 0
}catch{[IO.File]::WriteAllText($StateFile+'.message',$_.Exception.Message,[Text.Encoding]::ASCII);Write-Error $_;exit 1}
