$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot '../packaging/windows.ps1'
$fixture = Join-Path ([IO.Path]::GetTempPath()) ('virtufold-fixture-' + [Guid]::NewGuid())
$before = @(Get-ChildItem ([IO.Path]::GetTempPath()) -Directory -Filter 'virtufold-package-*' | ForEach-Object FullName)
$location = Get-Location
try {
  New-Item -ItemType Directory "$fixture/packaging", "$fixture/dist", "$fixture/stage" | Out-Null
  Copy-Item $source "$fixture/packaging/windows.ps1"
  foreach($name in @('LICENSE','NOTICE','THIRD_PARTY_NOTICES.txt')) { Set-Content "$fixture/dist/$name" 'fixture' }
  Set-Content "$fixture/package.json" '{"version":"0.3.0-beta.1"}'
  Set-Content "$fixture/stage/stale-marker" 'must remain outside build'
  function Copy-Item { throw 'fixture copy failure' }
  for($i=0;$i -lt 2;$i++) {
    $failed = $false
    try { & "$fixture/packaging/windows.ps1" } catch { $failed = $_.Exception.Message -eq 'fixture copy failure' }
    if (!$failed) { throw 'Expected copy failure not observed' }
    $after = @(Get-ChildItem ([IO.Path]::GetTempPath()) -Directory -Filter 'virtufold-package-*' | ForEach-Object FullName)
    if (@($after | Where-Object { $_ -notin $before }).Count) { throw 'Owned temporary stage leaked' }
    if (!(Test-Path "$fixture/stage/stale-marker")) { throw 'Unrelated stale stage was changed' }
    if (Test-Path "$fixture/installers") { throw 'Failed build emitted candidate outputs' }
  }
  Write-Output 'PASS PowerShell fixture: both copy-failure retries clean owned temporary staging and preserve unrelated stage'
} finally {
  Remove-Item Function:Copy-Item -ErrorAction SilentlyContinue
  Set-Location $location
  Remove-Item -LiteralPath $fixture -Recurse -Force
}
