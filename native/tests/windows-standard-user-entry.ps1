param([Parameter(Mandatory=$true)][string]$NodePath,[Parameter(Mandatory=$true)][string]$Script,[Parameter(Mandatory=$true)][string]$ArgumentsJson,[Parameter(Mandatory=$true)][string]$ExitReport)
$ErrorActionPreference='Stop'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$principal=[Security.Principal.WindowsPrincipal]::new($identity)
if($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'Qualification must execute with a standard-user token.'}
$homeDirectory=[Environment]::GetFolderPath('UserProfile')
$accountParts=$identity.Name.Split('\');$env:USERNAME=$accountParts[-1];$env:USERDOMAIN=$accountParts[0]
$env:USERPROFILE=$homeDirectory;$env:HOME=$homeDirectory
$env:APPDATA=[Environment]::GetFolderPath([System.Environment+SpecialFolder]::ApplicationData,[System.Environment+SpecialFolderOption]::Create);$env:LOCALAPPDATA=[Environment]::GetFolderPath([System.Environment+SpecialFolder]::LocalApplicationData,[System.Environment+SpecialFolderOption]::Create)
$env:TEMP=Join-Path $env:LOCALAPPDATA 'Temp';$env:TMP=$env:TEMP;New-Item -ItemType Directory -Force $env:TEMP|Out-Null
$env:NODE_OPTIONS=$null;$env:NODE_PATH=$null;$env:CI='true';$env:PYTHONDONTWRITEBYTECODE='1'
$env:PSModulePath=Join-Path ([Environment]::GetFolderPath('Windows')) 'System32\WindowsPowerShell\v1.0\Modules'
$arguments=@(Get-Content -LiteralPath $ArgumentsJson -Raw|ConvertFrom-Json)
& $NodePath $Script @arguments
$code=$LASTEXITCODE
@{schemaVersion=1;administrator=$false;sid=$identity.User.Value;home=$homeDirectory;exitCode=$code}|ConvertTo-Json|Set-Content -LiteralPath $ExitReport -Encoding UTF8
exit $code
