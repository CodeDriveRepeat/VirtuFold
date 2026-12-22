$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/../packaging/ensure-rdp.ps1"

# Mock the Windows component boundary. Never remove or install the host client.
$script:clientPresent = $true
$script:downloaded = 0
$script:started = 0
$script:signatureStatus = 'Valid'
$script:installerExit = 0
$script:installsClient = $true
function Get-VirtuFoldRdpClientPath { 'fixture-client.exe' }
function Test-VirtuFoldAdministrator { $true }
function Test-Path { param($LiteralPath,$PathType) $script:clientPresent }
function Invoke-WebRequest {
  param($Uri,$OutFile,[switch]$UseBasicParsing,$TimeoutSec)
  if ($Uri -notmatch '^https://go.microsoft.com/fwlink/\?linkid=(2247659|2247577)$') { throw 'Unexpected prerequisite source' }
  $script:downloaded++
  [IO.File]::WriteAllText($OutFile,'fixture, never execute')
}
function Get-AuthenticodeSignature {
  param($LiteralPath)
  [PSCustomObject]@{Status=$script:signatureStatus;SignerCertificate=[PSCustomObject]@{Subject='CN=Microsoft Windows, O=Microsoft Corporation, C=US'}}
}
function Start-Process {
  param($FilePath,$WorkingDirectory,$WindowStyle,[switch]$Wait,[switch]$PassThru)
  if ($WindowStyle -ne 'Hidden' -or !$Wait) { throw 'Prerequisite must be awaited with its helper hidden' }
  $script:started++
  $script:clientPresent=$script:installsClient
  [PSCustomObject]@{ExitCode=$script:installerExit}
}
if ((Ensure-VirtuFoldRdpClient) -ne 0 -or $script:downloaded -ne 0) { throw 'Existing client must be reused without download' }
$script:clientPresent=$false
if ((Ensure-VirtuFoldRdpClient -CheckOnly) -ne 2 -or $script:downloaded -ne 0) { throw 'Check-only must never install' }
if ((Ensure-VirtuFoldRdpClient) -ne 0 -or $script:downloaded -ne 1 -or $script:started -ne 1) { throw 'Missing client must install automatically' }
$script:clientPresent=$false
$script:signatureStatus='NotSigned'
$script:started=0
$failed=$false
try { Ensure-VirtuFoldRdpClient | Out-Null } catch { $failed=$_.Exception.Message -like '*valid Microsoft signature*' }
if (!$failed -or $script:started -ne 0) { throw 'An untrusted prerequisite must never run' }
$script:signatureStatus='Valid'
$script:installerExit=5
$failed=$false
try { Ensure-VirtuFoldRdpClient | Out-Null } catch { $failed=$_.Exception.Message -like '*installation failed*' }
if (!$failed) { throw 'Installer failure must prevent success' }
$script:clientPresent=$false
$script:installerExit=0
$script:installsClient=$false
$failed=$false
try { Ensure-VirtuFoldRdpClient | Out-Null } catch { $failed=$_.Exception.Message -like '*still missing*' }
if (!$failed) { throw 'A successful exit without the client must be rejected' }
Write-Output 'PASS RDP prerequisite: reuse, check-only, automatic installation, signature rejection, installer failure, post-install validation'
