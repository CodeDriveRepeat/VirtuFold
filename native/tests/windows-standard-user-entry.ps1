param([Parameter(Mandatory=$true)][string]$NodePath,[Parameter(Mandatory=$true)][string]$Script,[Parameter(Mandatory=$true)][string]$ArgumentsJson,[Parameter(Mandatory=$true)][string]$ExitReport)
$ErrorActionPreference='Stop'
trap { [Console]::Error.WriteLine($_.InvocationInfo.PositionMessage);[Console]::Error.WriteLine($_.Exception.Message);exit 1 }
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$principal=[Security.Principal.WindowsPrincipal]::new($identity)
if($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'Qualification must execute with a standard-user token.'}
# CreateProcessWithLogon does not initialize every shell known-folder cache.
# Resolve the loaded profile by the actual token SID, never runner environment.
$profileKey='Registry::HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\'+$identity.User.Value
$homeDirectory=[Environment]::ExpandEnvironmentVariables([string](Get-ItemProperty -LiteralPath $profileKey -Name ProfileImagePath).ProfileImagePath)
if(!$homeDirectory -or ![IO.Path]::IsPathRooted($homeDirectory) -or !(Test-Path -LiteralPath $homeDirectory)){throw 'The standard-user profile was not loaded.'}
$accountParts=$identity.Name.Split('\');$env:USERNAME=$accountParts[-1];$env:USERDOMAIN=$accountParts[0]
$env:USERPROFILE=$homeDirectory;$env:HOME=$homeDirectory
$env:APPDATA=Join-Path $homeDirectory 'AppData\Roaming';$env:LOCALAPPDATA=Join-Path $homeDirectory 'AppData\Local'
New-Item -ItemType Directory -Force $env:APPDATA,$env:LOCALAPPDATA|Out-Null
$env:TEMP=Join-Path $env:LOCALAPPDATA 'Temp';$env:TMP=$env:TEMP;New-Item -ItemType Directory -Force $env:TEMP|Out-Null
$env:NODE_OPTIONS=$null;$env:NODE_PATH=$null;$env:CI='true';$env:PYTHONDONTWRITEBYTECODE='1'
$env:PSModulePath=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\Modules'
$arguments=@(Get-Content -LiteralPath $ArgumentsJson -Raw|ConvertFrom-Json)
& $NodePath $Script @arguments
$code=$LASTEXITCODE
@{schemaVersion=1;administrator=$false;sid=$identity.User.Value;home=$homeDirectory;exitCode=$code}|ConvertTo-Json|Set-Content -LiteralPath $ExitReport -Encoding UTF8
exit $code
