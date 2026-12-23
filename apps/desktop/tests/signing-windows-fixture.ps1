$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/../packaging/signing/windows.ps1"
function Must-Fail([scriptblock]$Action) {
  $failed = $false
  try { & $Action } catch { $failed = $true }
  if (!$failed) { throw 'Expected publisher verification failure' }
}
$valid = [pscustomobject]@{Status='Valid';SignerCertificate=[pscustomobject]@{Subject='CN=Fixture'};TimeStamperCertificate=[pscustomobject]@{Subject='CN=Timestamp'}}
Assert-PublisherSignature $valid 'CN=Fixture'
Must-Fail { Assert-PublisherSignature $valid '' }
Must-Fail { Assert-PublisherSignature $valid 'CN=Other publisher' }
$valid.Status = 'NotTrusted'
Must-Fail { Assert-PublisherSignature $valid 'CN=Fixture' }
$valid.Status = 'Valid'
$valid.TimeStamperCertificate = $null
Must-Fail { Assert-PublisherSignature $valid 'CN=Fixture' }
$tokens = $null; $errors = $null
[System.Management.Automation.Language.Parser]::ParseFile("$PSScriptRoot/inspect-windows-documentation.ps1", [ref]$tokens, [ref]$errors) | Out-Null
if ($errors.Count) { throw 'Signed installer inspection script has syntax errors' }
Write-Output 'PASS publisher identity, trust/timestamp rejection and inspection syntax fixtures'
