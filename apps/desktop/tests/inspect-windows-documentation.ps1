param([switch]$VerifyRuntime)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot/.."
$installers = @(Get-ChildItem installers -Recurse -File -Filter 'VirtuFold-*-Windows-x64.exe')
if ($installers.Count -ne 1) { throw 'Expected one freshly built Windows installer' }
$installer = $installers[0]
$inspection = Join-Path ([IO.Path]::GetTempPath()) ('virtufold-inspect-' + [Guid]::NewGuid())
$docs = (Resolve-Path '../../docs/user').Path
$records = @()
try {
  $process = Start-Process -FilePath $installer.FullName -ArgumentList @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/NOICONS', "/DIR=`"$inspection`"") -Wait -PassThru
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
  }
  $report = @{ scope = 'Native installer execution and exact installed documentation comparison; not full platform qualification'; sourceRevision = $env:GITHUB_SHA; installer = $installer.Name; installerSha256 = (Get-FileHash $installer.FullName -Algorithm SHA256).Hash.ToLowerInvariant(); files = $records }
  $report | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 (Join-Path $installer.DirectoryName 'packaged-documentation.json')
} finally {
  $uninstaller = Join-Path $inspection 'unins000.exe'
  if (Test-Path -LiteralPath $uninstaller) {
    $process = Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Inspection uninstall failed: $($process.ExitCode)" }
  }
  if (Test-Path -LiteralPath $inspection) { Remove-Item -LiteralPath $inspection -Recurse -Force }
}
