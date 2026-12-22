param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'

# Microsoft's built-in Remote Desktop Connection reinstaller, not the retired Store client.
# https://learn.microsoft.com/windows-server/remote/remote-desktop-services/clients/uninstall-remote-desktop-connection
function Get-VirtuFoldRdpClientPath {
  Join-Path $env:WINDIR 'System32\mstsc.exe'
}
function Test-VirtuFoldAdministrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
function Ensure-VirtuFoldRdpClient {
  param([switch]$CheckOnly)
  $client = Get-VirtuFoldRdpClientPath
  if (Test-Path -LiteralPath $client -PathType Leaf) { Write-Host 'Remote Desktop Connection is already installed.'; return 0 }
  if ($CheckOnly) { Write-Host 'Remote Desktop Connection is missing.'; return 2 }
  if (!(Test-VirtuFoldAdministrator)) { throw 'Administrator approval is required to restore the Windows Remote Desktop Connection component.' }
  $architecture = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  $url = if ($architecture -eq 'ARM64') { 'https://go.microsoft.com/fwlink/?linkid=2247577' } else { 'https://go.microsoft.com/fwlink/?linkid=2247659' }
  $taskDirectory = Join-Path ([IO.Path]::GetTempPath()) ('VirtuFold-Rdp-' + [Guid]::NewGuid())
  New-Item -ItemType Directory -Path $taskDirectory | Out-Null
  $installer = Join-Path $taskDirectory 'RemoteDesktopConnection-setup.exe'
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $url -OutFile $installer -UseBasicParsing -TimeoutSec 180
    $signature = Get-AuthenticodeSignature -LiteralPath $installer
    if ($signature.Status -ne 'Valid' -or !$signature.SignerCertificate -or $signature.SignerCertificate.Subject -notmatch '(^|,\s*)O=Microsoft Corporation(,|$)') {
      throw 'The Remote Desktop installer does not have a valid Microsoft signature. It was not executed.'
    }
    # Microsoft documents setup.exe without extra switches; it needs no configuration input.
    $process = Start-Process -FilePath $installer -WorkingDirectory $taskDirectory -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -notin @(0,3010)) { throw "Remote Desktop Connection installation failed (exit $($process.ExitCode))." }
    if ($process.ExitCode -eq 3010) { return 3010 }
    if (!(Test-Path -LiteralPath $client -PathType Leaf)) { throw 'The installer completed but mstsc.exe is still missing. Repair Windows Remote Desktop Connection and rerun VirtuFold setup.' }
    Write-Host 'Remote Desktop Connection installed successfully.'
    return 0
  } finally {
    if ([IO.File]::Exists($installer)) { Remove-Item -LiteralPath $installer -Force }
    if ([IO.Directory]::Exists($taskDirectory) -and [IO.Directory]::GetFileSystemEntries($taskDirectory).Length -eq 0) { Remove-Item -LiteralPath $taskDirectory }
  }
}
if ($MyInvocation.InvocationName -ne '.') {
  try { exit (Ensure-VirtuFoldRdpClient -CheckOnly:$CheckOnly) }
  catch {
    $_.Exception.Message | Set-Content -LiteralPath (Join-Path ([IO.Path]::GetTempPath()) 'VirtuFold-RdpPrerequisite.log')
    Write-Error $_.Exception.Message
    exit 1
  }
}
