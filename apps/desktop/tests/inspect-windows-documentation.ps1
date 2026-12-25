param([switch]$VerifyRuntime,[string]$ReportPath)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot/.."
$installers = @(Get-ChildItem installers -Recurse -File -Filter 'VirtuFold-*-Windows-x64.exe')
if ($installers.Count -ne 1) { throw 'Expected one freshly built Windows installer' }
$installer = $installers[0]
$principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  # Build/sign as runneradmin, but execute the actual per-user installer with
  # the same ordinary token as the native lifecycle qualification.
  $repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
  $evidence = Join-Path $repo ('apps/desktop/test-evidence/windows-documentation-' + [guid]::NewGuid())
  New-Item -ItemType Directory -Path $evidence | Out-Null
  $argumentsPath = Join-Path $evidence 'arguments.json'
  $childReport = Join-Path $evidence 'packaged-documentation.json'
  $arguments = @($PSCommandPath,$childReport)
  if ($VerifyRuntime) { $arguments += '-VerifyRuntime' }
  [IO.File]::WriteAllText($argumentsPath,(ConvertTo-Json -InputObject $arguments -Compress),[Text.UTF8Encoding]::new($false))
  & (Join-Path $repo 'native/tests/windows-standard-user.ps1') -NodePath (Get-Command node).Source -Script (Join-Path $repo 'native/tests/windows-documentation-entry.mjs') -ArgumentsJson $argumentsPath -Evidence $evidence
  if ($LASTEXITCODE -ne 0) { throw 'Standard-user installed documentation inspection failed' }
  $destination = if ($ReportPath) { $ReportPath } else { Join-Path $installer.DirectoryName 'packaged-documentation.json' }
  Copy-Item -LiteralPath $childReport -Destination $destination
  return
}
$inspection = Join-Path ([IO.Path]::GetTempPath()) ('virtufold-inspect-' + [Guid]::NewGuid())
$docs = (Resolve-Path '../../docs/user').Path
$records = @()
try {
  $logDirectory = if ($ReportPath) { Split-Path -Parent $ReportPath } else { $installer.DirectoryName }
  $installLog = Join-Path $logDirectory 'documentation-install.log'
  $process = Start-Process -FilePath $installer.FullName -ArgumentList @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/NOICONS', "/DIR=`"$inspection`"", "/LOG=`"$installLog`"") -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw "Installer inspection failed: $($process.ExitCode)" }
  foreach ($file in Get-ChildItem $docs -Recurse -File) {
    $relative = $file.FullName.Substring($docs.Length + 1)
    $actual = Join-Path "$inspection/user" $relative
    if (!(Test-Path -LiteralPath $actual -PathType Leaf)) { throw "Missing installed documentation: $relative" }
    $expected = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    if ((Get-FileHash -LiteralPath $actual -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw "Installed documentation differs: $relative" }
    $records += @{ path = $relative.Replace('\', '/'); sha256 = $expected }
  }
  $installed = @(Get-ChildItem "$inspection/user" -Recurse -File)
  if ($installed.Count -ne $records.Count) { throw 'Unexpected installed documentation files' }
  if ($VerifyRuntime) {
    & "$inspection/node.exe" tests/packaged-shell.mjs $inspection
    if ($LASTEXITCODE -ne 0) { throw 'Signed package terminal/OpenTofu smoke test failed' }
    & "$inspection/node.exe" tests/packaged-qemu.mjs "$inspection/qemu"
    if ($LASTEXITCODE -ne 0) { throw 'Signed package QEMU smoke test failed' }
    & "$inspection/node.exe" ../../native/tests/windows-installed-health.mjs $inspection
    if ($LASTEXITCODE -ne 0) { throw 'Fresh installed candidate manager readiness failed' }
  }
  $report = @{ scope = 'Native installer execution and exact installed documentation comparison; not full platform qualification'; freshManagerReadinessChecked = [bool]$VerifyRuntime; sourceRevision = $env:GITHUB_SHA; installer = $installer.Name; installerSha256 = (Get-FileHash $installer.FullName -Algorithm SHA256).Hash.ToLowerInvariant(); files = $records }
  $destination = if ($ReportPath) { $ReportPath } else { Join-Path $installer.DirectoryName 'packaged-documentation.json' }
  $report | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 $destination
} finally {
  $uninstaller = Join-Path $inspection 'unins000.exe'
  if (Test-Path -LiteralPath $uninstaller) {
    $uninstallLog = Join-Path $logDirectory 'documentation-uninstall.log'
    $process = Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$uninstallLog`"") -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Inspection uninstall failed: $($process.ExitCode)" }
  }
  if (Test-Path -LiteralPath $inspection) { Remove-Item -LiteralPath $inspection -Recurse -Force }
}
