param([ValidateSet('inspect','restore-registration')][string]$Action='inspect',[Parameter(Mandatory=$true)][string]$AppRoot,[string]$SnapshotPath,[int]$InstallerPid=0)
$ErrorActionPreference='Stop'
$env:PSModulePath=Join-Path ([Environment]::GetFolderPath('Windows')) 'System32\WindowsPowerShell\v1.0\Modules'
$principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'Run this per-user installer as your desktop user without elevation.'}
$AppRoot=[IO.Path]::GetFullPath($AppRoot).TrimEnd('\')
if($AppRoot -eq [IO.Path]::GetPathRoot($AppRoot).TrimEnd('\')){throw 'An application cannot be installed at a drive root.'}
$key='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\VirtuFold_is1'
function Entry-Path([string]$Kind){
 $folder=if($Kind -eq 'programs'){[System.Environment+SpecialFolder]::Programs}else{[System.Environment+SpecialFolder]::Startup}
 return Join-Path ([Environment]::GetFolderPath($folder,[System.Environment+SpecialFolderOption]::DoNotVerify)) 'VirtuFold.lnk'
}
function Owned-Shortcut([string]$File){
 $shell=New-Object -ComObject WScript.Shell
 try{$shortcut=$shell.CreateShortcut($File);return ($shortcut.TargetPath -ieq (Join-Path $AppRoot 'node.exe') -and ($shortcut.Arguments.Replace('/','\').ToLowerInvariant().Contains((Join-Path $AppRoot 'scripts\serve.mjs').ToLowerInvariant()) -or $shortcut.Arguments.Replace('/','\').ToLowerInvariant().Contains((Join-Path $AppRoot 'scripts\installed-launcher.mjs').ToLowerInvariant())))}
 finally{if($shortcut){[void][Runtime.InteropServices.Marshal]::ReleaseComObject($shortcut)};[void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell)}
}
function Read-Entrypoints {
 return @('programs','startup'|ForEach-Object {
  $kind=$_;$file=Entry-Path $kind;$exists=Test-Path -LiteralPath $file
  if($exists){$info=Get-Item -LiteralPath $file;if($info.PSIsContainer -or $info.Length -gt 8192 -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint) -or !(Owned-Shortcut $file)){throw 'An application shortcut has unknown ownership; preserve it before setup.'}}
  @{kind=$kind;exists=$exists;bytes=$(if($exists){[Convert]::ToBase64String([IO.File]::ReadAllBytes($file))}else{''})}
 })
}
function Restore-Entrypoints($Snapshot){
 $items=if($Snapshot){@($Snapshot.entrypoints)}else{@(@{kind='programs';exists=$false;bytes=''},@{kind='startup';exists=$false;bytes=''})}
 if($items.Count -ne 2 -or @($items.kind|Sort-Object -Unique).Count -ne 2){throw 'Invalid entrypoint snapshot'}
 foreach($entry in $items){if($entry.kind -notin @('programs','startup') -or $entry.exists -isnot [bool]){throw 'Invalid entrypoint snapshot'};if($entry.exists){$bytes=[Convert]::FromBase64String($entry.bytes);if($bytes.Length -gt 8192){throw 'Oversized entrypoint snapshot'}}}
 foreach($entry in $items){
  $file=Entry-Path $entry.kind
  if($entry.exists){New-Item -ItemType Directory -Force (Split-Path -Parent $file)|Out-Null;$temporary=$file+'.'+[guid]::NewGuid()+'.tmp';[IO.File]::WriteAllBytes($temporary,[Convert]::FromBase64String($entry.bytes));Move-Item -LiteralPath $temporary -Destination $file -Force}
  elseif(Test-Path -LiteralPath $file){if(!(Owned-Shortcut $file)){throw 'An unknown shortcut was preserved rather than removed'};Remove-Item -LiteralPath $file}
 }
}
function Read-Registration([switch]$AllowOrphans) {
 if(!(Test-Path -LiteralPath $key)){if(!$AllowOrphans -and @(Read-Entrypoints|Where-Object exists).Count){throw 'An unregistered VirtuFold shortcut already exists; preserve it before setup.'};return $null}
 $registry=Get-Item -LiteralPath $key
 try{
 if(@($registry.GetSubKeyNames()).Count){throw 'Unknown application registration subkeys; preserve them for recovery.'}
 $location=[string]$registry.GetValue('InstallLocation')
 if(!$location -or [IO.Path]::GetFullPath($location).TrimEnd('\') -ine $AppRoot){throw 'Existing VirtuFold registration belongs to another directory.'}
 $values=@($registry.GetValueNames()|ForEach-Object {
  $name=$_;$kind=[string]$registry.GetValueKind($name)
  if(!$name -or $kind -notin @('String','ExpandString','DWord')){throw 'Unknown registration value type; preserve it for recovery.'}
  @{name=$name;kind=$kind;value=$registry.GetValue($name,$null,[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)}
 })
 return @{installLocation=$location;values=$values;entrypoints=Read-Entrypoints}
 }finally{$registry.Close()}
}
if($Action -eq 'restore-registration'){
 $snapshot=Get-Content -LiteralPath $SnapshotPath -Raw|ConvertFrom-Json
 $current=Read-Registration -AllowOrphans
 if($snapshot -and [IO.Path]::GetFullPath($snapshot.installLocation).TrimEnd('\') -ine $AppRoot){throw 'Registration snapshot identity changed.'}
 if($snapshot){foreach($value in $snapshot.values){if(!$value.name -or $value.kind -notin @('String','ExpandString','DWord')){throw 'Unknown registration snapshot value.'}}}
 Restore-Entrypoints $snapshot
 if($current){Remove-Item -LiteralPath $key}
 if($snapshot){
  New-Item -Path $key -Force|Out-Null
  foreach($value in $snapshot.values){
   if(!$value.name -or $value.kind -notin @('String','ExpandString','DWord')){throw 'Unknown registration snapshot value.'}
   New-ItemProperty -LiteralPath $key -Name $value.name -PropertyType $value.kind -Value $value.value -Force|Out-Null
  }
 }
 exit 0
}
$registration=Read-Registration
# Match application images and external Node invocations by literal path. Never
# kill a process, and never infer ownership from a PID or a friendly name alone.
$prefix=$AppRoot.ToLowerInvariant()+'\'
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
# Inno's original uninstaller remains alive while its temporary second phase
# removes the payload. Exempt only that exact verified parent, never an image
# name or unrelated process which happens to be called an uninstaller.
$originalUninstallerPid=0;$originalUninstallerStart=$null;$originalUninstallerImage=$null
if($InstallerPid){
 $initiator=Get-CimInstance Win32_Process -Filter "ProcessId = $InstallerPid"
 if($initiator -and $initiator.Name -ieq '_unins.tmp'){
  $parent=Get-CimInstance Win32_Process -Filter ("ProcessId = "+$initiator.ParentProcessId)
  if($parent -and $parent.Name -match '^unins[0-9]+\.exe$' -and $parent.ExecutablePath -and [IO.Path]::GetDirectoryName($parent.ExecutablePath) -ieq $AppRoot -and $initiator.CommandLine -and $initiator.CommandLine.ToLowerInvariant().Contains(('/SECONDPHASE="'+$parent.ExecutablePath+'"').ToLowerInvariant()) -and $parent.CreationDate -le $initiator.CreationDate){
   $owner=Invoke-CimMethod -InputObject $parent -MethodName GetOwnerSid -ErrorAction SilentlyContinue
   if($owner.ReturnValue -eq 0 -and $owner.Sid -eq $sid){$originalUninstallerPid=$parent.ProcessId;$originalUninstallerStart=$parent.CreationDate;$originalUninstallerImage=$parent.ExecutablePath}
  }
 }
}
foreach($process in @(Get-CimInstance Win32_Process)){
 if($process.ProcessId -eq $InstallerPid){continue}
 if($process.ProcessId -eq $originalUninstallerPid -and $process.CreationDate -eq $originalUninstallerStart -and $process.ExecutablePath -ieq $originalUninstallerImage){continue}
 $image=([string]$process.ExecutablePath).Replace('/','\').ToLowerInvariant()
 $command=([string]$process.CommandLine).Replace('/','\').ToLowerInvariant()
 $runtime=$process.Name -match '^(node|qemu-system-.+|qemu-img|tofu|virtufold-tpm-tool)\.exe$'
 if(($image -and $image.StartsWith($prefix)) -or $command.Contains($prefix)){throw 'VirtuFold application processes are still running. Shut down guests and quit every manager before setup or uninstall.'}
 if($runtime -and !$image -and !$command){
  $owner=Invoke-CimMethod -InputObject $process -MethodName GetOwnerSid -ErrorAction SilentlyContinue
  if($owner.ReturnValue -eq 0 -and $owner.Sid -eq $sid){throw 'An own-account runtime has unresolved identity. Resolve it before installation.'}
 }
}
function Check-Images([string]$Directory){
 foreach($entry in @(Get-ChildItem -LiteralPath $Directory -Force)){
  if($entry.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Application payload links are not supported during installation.'}
  if($entry.PSIsContainer){Check-Images $entry.FullName;continue}
  if($entry.Name -match '^unins\d+\.(exe|dat|msg)$'){continue}
  if($entry.Extension -in @('.exe','.dll','.node')){
   $attributes=$entry.Attributes;$handle=$null
   try{if($attributes -band [IO.FileAttributes]::ReadOnly){[IO.File]::SetAttributes($entry.FullName,($attributes -band (-bnot [IO.FileAttributes]::ReadOnly)))};$handle=[IO.File]::Open($entry.FullName,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}
   catch{throw ('An application binary is in use or not writable. Stop its owning process before installation: '+$entry.FullName)}
   finally{if($handle){$handle.Dispose()};[IO.File]::SetAttributes($entry.FullName,$attributes)}
  }
 }
}
if(Test-Path -LiteralPath $AppRoot){Check-Images $AppRoot}
@{administrator=$false;registration=$registration}|ConvertTo-Json -Depth 8 -Compress
