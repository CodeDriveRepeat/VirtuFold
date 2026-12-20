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
  Copy-Item -Recurse dist,scripts,../../docs/user $payload
  Copy-Item (Get-Command node).Source "$payload/node.exe"
  $qemu = Join-Path $stage 'qemu.exe'
  Invoke-WebRequest 'https://qemu.weilnetz.de/w64/qemu-w64-setup-20261218.exe' -OutFile $qemu
  if ((Get-FileHash $qemu -Algorithm SHA512).Hash -ne 'ce9e978ccf715a9cb987c7097ce7e99eb60567af771672eb215895943e89e3e0fa86dafa21394cd4dcfcb9b3f796515c43daa3dd1bef8983917bcc0466a6d2c8') { throw 'QEMU checksum mismatch' }
  7z x $qemu "-o$payload/qemu" -y | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'QEMU extraction failed' }
  & "$payload/qemu/qemu-system-x86_64.exe" --version
  if ($LASTEXITCODE -ne 0) { throw 'QEMU runtime check failed' }
  & "$payload/qemu/qemu-img.exe" --version
  if ($LASTEXITCODE -ne 0) { throw 'qemu-img failed' }
  & "$payload/node.exe" tests/packaged-qemu.mjs "$payload/qemu"
  if ($LASTEXITCODE -ne 0) { throw 'QEMU smoke test failed' }
  Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/v$(node -p process.versions.node)/LICENSE" -OutFile "$payload/Node-LICENSE"
  & 'C:/Program Files (x86)/Inno Setup 6/ISCC.exe' "/DStageDir=$payload" "/DOutputDir=$stage/output" "/DAppVersion=$version" "/DNumericVersion=$numericVersion" packaging/windows.iss
  if ($LASTEXITCODE -ne 0) { throw 'Compiler failed' }
  $candidate = Join-Path $PWD "installers/$version-$([Guid]::NewGuid())"
  New-Item -ItemType Directory $candidate | Out-Null
  Move-Item "$stage/output/VirtuFold-$version-Windows-x64.exe" $candidate
} finally {
  Remove-Item -LiteralPath $stage -Recurse -Force
}
