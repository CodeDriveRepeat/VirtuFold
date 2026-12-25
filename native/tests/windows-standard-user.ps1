param([Parameter(Mandatory=$true)][string]$NodePath,[Parameter(Mandatory=$true)][string]$Script,[Parameter(Mandatory=$true)][string]$ArgumentsJson,[Parameter(Mandatory=$true)][string]$Evidence,[int]$TimeoutSeconds=2400)
$ErrorActionPreference='Stop'
$principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if(!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'This disposable CI account wrapper requires the runner administrator.'}
$Evidence=[IO.Path]::GetFullPath($Evidence);New-Item -ItemType Directory -Force $Evidence|Out-Null
$name='vfqa'+([guid]::NewGuid().ToString('N').Substring(0,10));$password=ConvertTo-SecureString ('Aa1!'+[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N')) -AsPlainText -Force
$user=New-LocalUser -Name $name -Password $password -AccountNeverExpires -PasswordNeverExpires -Description 'Disposable VirtuFold CI qualification account'
$sid=$user.SID.Value
try{
 $users=Get-LocalGroup -SID 'S-1-5-32-545';Add-LocalGroupMember -Group $users.Name -Member $name
 $repository=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
 & icacls.exe $repository /grant ($name+':(OI)(CI)RX') /T /Q|Out-Null;if($LASTEXITCODE -ne 0){throw 'Could not grant read access to qualification source.'}
 & icacls.exe $Evidence /grant ($name+':(OI)(CI)M') /T /Q|Out-Null;if($LASTEXITCODE -ne 0){throw 'Could not grant qualification evidence access.'}
 $credential=[Management.Automation.PSCredential]::new(('.\'+$name),$password)
 $entry=Join-Path $PSScriptRoot 'windows-standard-user-entry.ps1'
 $arguments=@('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',('"'+$entry+'"'),'-NodePath',('"'+$NodePath+'"'),'-Script',('"'+$Script+'"'),'-ArgumentsJson',('"'+$ArgumentsJson+'"'),'-ExitReport',('"'+(Join-Path $Evidence 'standard-user.json')+'"'))
 $process=Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -ArgumentList $arguments -Credential $credential -LoadUserProfile -WindowStyle Hidden -RedirectStandardOutput (Join-Path $Evidence 'standard-user.stdout.log') -RedirectStandardError (Join-Path $Evidence 'standard-user.stderr.log') -PassThru
 if(!$process.WaitForExit($TimeoutSeconds*1000)){throw 'Standard-user qualification timed out; retain its evidence.'}
 if($process.ExitCode -ne 0){throw ('Standard-user qualification failed: '+$process.ExitCode)}
}finally{
 # The account was created by this invocation and owns only disposable fixtures.
 foreach($owned in @(Get-CimInstance Win32_Process)){
  if($owned.Name -notmatch '^(node|powershell|qemu-system-x86_64|virtufold-tpm-tool)\.exe$'){continue}
  $owner=Invoke-CimMethod -InputObject $owned -MethodName GetOwnerSid -ErrorAction SilentlyContinue
  if($owner.ReturnValue -eq 0 -and $owner.Sid -eq $sid){
   $item=Get-Process -Id $owned.ProcessId -ErrorAction SilentlyContinue
   if($item -and [Math]::Abs(($item.StartTime.ToUniversalTime()-$owned.CreationDate.ToUniversalTime()).TotalSeconds) -lt 1){$item.Kill();$item.WaitForExit(10000)|Out-Null}
  }
 }
 Remove-LocalUser -Name $name -ErrorAction SilentlyContinue
 $profile=Get-CimInstance Win32_UserProfile|Where-Object SID -eq $sid
 if($profile -and !$profile.Loaded){$profile|Remove-CimInstance -ErrorAction SilentlyContinue}
}
