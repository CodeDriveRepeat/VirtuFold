param(
  [string]$RuntimeDirectory,
  [string]$NodeDirectory,
  [string]$CompilerPath
)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot/.."
foreach ($notice in @('THIRD_PARTY_NOTICES.txt', 'LICENSE', 'NOTICE')) {
  if (!(Test-Path "dist/$notice") -or (Get-Item "dist/$notice").Length -eq 0) { throw "Build required: missing dist/$notice" }
}
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+(-(alpha|beta|rc)\.\d+)?$') { throw 'Invalid package version' }
$numericVersion = ($version -split '-')[0] + '.0'
$stage = Join-Path ([IO.Path]::GetTempPath()) ('virtufold-package-' + [Guid]::NewGuid())
New-Item -ItemType Directory $stage | Out-Null
try {
  $payload = Join-Path $stage 'payload'
  New-Item -ItemType Directory "$payload/qemu", "$stage/output" | Out-Null
  Copy-Item -Recurse dist,scripts,tools,../../docs/user $payload
  Copy-Item -LiteralPath packaging/VirtuFold.ico -Destination "$payload/dist/VirtuFold.ico"
  New-Item -ItemType Directory "$payload/node_modules" | Out-Null
  & node scripts/stage-runtime.mjs $payload
  if ($LASTEXITCODE -ne 0) { throw 'Runtime dependency staging failed' }
  $cache = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../../.native-build'))
  if (!$RuntimeDirectory) { $RuntimeDirectory = $env:VIRTUFOLD_PACKAGE_RUNTIME }
  if (!$RuntimeDirectory) { throw 'Provide -RuntimeDirectory (or VIRTUFOLD_PACKAGE_RUNTIME) pointing to a complete native TPM runtime produced by native/build/stage-windows.mjs. Stock QEMU is not a substitute.' }
  $RuntimeDirectory = (Resolve-Path -LiteralPath $RuntimeDirectory).Path
  if (!$NodeDirectory) { $NodeDirectory = Join-Path $cache 'node-v26.15.1-win-x64' }
  $node = Join-Path $NodeDirectory 'node.exe'
  $nodeSignature = Get-AuthenticodeSignature -LiteralPath $node
  if ($nodeSignature.Status -ne 'Valid' -or $nodeSignature.SignerCertificate.Subject -notmatch 'OpenJS Foundation') { throw 'Node must have a valid OpenJS Foundation signature' }
  $nodeVersion = (& $node -p process.versions.node).Trim()
  if ($LASTEXITCODE -ne 0 -or $nodeVersion -ne '26.15.1') { throw 'This candidate requires the verified Node 26.15.1 LTS runtime' }
  Copy-Item -LiteralPath $node -Destination "$payload/node.exe"
  Copy-Item -LiteralPath (Join-Path $NodeDirectory 'LICENSE') -Destination "$payload/Node-LICENSE"
  & $node scripts/runtime-manifest.mjs $RuntimeDirectory
  if ($LASTEXITCODE -ne 0) { throw 'Native runtime integrity verification failed' }
  $manifest = Get-Content -LiteralPath (Join-Path $RuntimeDirectory 'virtufold-runtime.json') -Raw | ConvertFrom-Json
  if (!$manifest.files.'share/keymaps/en-us') { throw 'The current UI requires a complete native runtime with VNC keyboard maps. Restage with native/build/stage-windows.mjs.' }
  if ($manifest.qemuVersion -ne '11.2.0') { throw 'This candidate requires the current QEMU 11.2.0 native runtime' }
  foreach ($entry in $manifest.files.PSObject.Properties) {
    $target = Join-Path "$payload/qemu" $entry.Name
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
    Copy-Item -LiteralPath (Join-Path $RuntimeDirectory $entry.Name) -Destination $target
  }
  Copy-Item -LiteralPath (Join-Path $RuntimeDirectory 'virtufold-runtime.json') -Destination "$payload/qemu/virtufold-runtime.json"
  & $node scripts/runtime-manifest.mjs "$payload/qemu"
  if ($LASTEXITCODE -ne 0) { throw 'Staged native runtime integrity verification failed' }
  $qemuIdentity = (& "$payload/qemu/qemu-system-x86_64.exe" --version | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $qemuIdentity -notmatch '^QEMU emulator version 11\.2\.0\b') { throw 'QEMU runtime version differs from the current pinned native runtime' }
  $imageIdentity = (& "$payload/qemu/qemu-img.exe" --version | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $imageIdentity -notmatch '^qemu-img version 11\.2\.0\b') { throw 'qemu-img version differs from the current pinned native runtime' }
  Write-Output $qemuIdentity
  Write-Output $imageIdentity
  & "$payload/node.exe" tests/packaged-shell.mjs $payload
  if ($LASTEXITCODE -ne 0) { throw 'Packaged terminal smoke test failed' }
  & "$payload/node.exe" tests/packaged-qemu.mjs "$payload/qemu"
  if ($LASTEXITCODE -ne 0) { throw 'QEMU smoke test failed' }
  & "$payload/node.exe" scripts/update-manifest.mjs $payload $version
  if ($LASTEXITCODE -ne 0) { throw 'Application update manifest generation failed' }
  $updateManifestPath = Join-Path $payload 'application-update.json'
  $updateManifestHash = (Get-FileHash -LiteralPath $updateManifestPath -Algorithm SHA256).Hash.ToLowerInvariant()
  $updateManifest = Get-Content -LiteralPath $updateManifestPath -Raw | ConvertFrom-Json
  [long]$payloadBytes = (Get-Item -LiteralPath $updateManifestPath).Length
  foreach ($entry in $updateManifest.files.PSObject.Properties) { $payloadBytes += [long]$entry.Value.bytes }
  if (!$CompilerPath) { $CompilerPath = Join-Path $cache 'inno-7.1.1/ISCC.exe' }
  $compilerSignature = Get-AuthenticodeSignature -LiteralPath $CompilerPath
  if ($compilerSignature.Status -ne 'Valid' -or $compilerSignature.SignerCertificate.Subject -notmatch 'Pyrsys B.V.') { throw 'Use the verified official Inno Setup 7.1.1 compiler' }
  $compilerVersion = (& $CompilerPath --version | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or $compilerVersion -notmatch '(?m)^7\.1\.1(?:\s|$)') { throw 'Inno Setup 7.1.1 is required' }
  & $CompilerPath --quiet "/DStageDir=$payload" "/DOutputDir=$stage/output" "/DAppVersion=$version" "/DNumericVersion=$numericVersion" "/DUpdateManifestSha256=$updateManifestHash" "/DPayloadBytes=$payloadBytes" packaging/windows.iss
  if ($LASTEXITCODE -ne 0) { throw 'Compiler failed' }
  $candidate = Join-Path $PWD "installers/$version-$([Guid]::NewGuid())"
  New-Item -ItemType Directory $candidate | Out-Null
  Move-Item "$stage/output/VirtuFold-$version-Windows-x64.exe" $candidate
  & "$payload/node.exe" scripts/export-update.mjs $payload (Join-Path $candidate "VirtuFold-$version-win32-x64-update.tar.gz")
  if ($LASTEXITCODE -ne 0) { throw 'Local application update bundle export failed' }
  $installer = Join-Path $candidate "VirtuFold-$version-Windows-x64.exe"
  [ordered]@{schemaVersion=1;createdAt=[DateTime]::UtcNow.ToString('o');nodeVersion=$nodeVersion;qemuVersion=$manifest.qemuVersion;runtimeManifestSha256=(Get-FileHash -LiteralPath "$payload/qemu/virtufold-runtime.json" -Algorithm SHA256).Hash;installerSha256=(Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash;signed=$false;installedAcceptance=$false;windows11InstallationVerified=($manifest.windows11InstallationVerified -eq $true)} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $candidate 'windows-candidate.json') -Encoding utf8
  Write-Output "Created unsigned candidate: $installer"
} finally {
  $resolvedStage = [IO.Path]::GetFullPath($stage)
  $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
  if (!$resolvedStage.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -or (Split-Path -Leaf $resolvedStage) -notmatch '^virtufold-package-[0-9a-f-]{36}$') { throw 'Refusing cleanup outside owned temporary package directory' }
  Remove-Item -LiteralPath $resolvedStage -Recurse -Force
}
