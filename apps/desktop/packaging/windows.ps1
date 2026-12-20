$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot/.."
foreach ($notice in @('THIRD_PARTY_NOTICES.txt', 'LICENSE', 'NOTICE')) {
  if (!(Test-Path "dist/$notice") -or (Get-Item "dist/$notice").Length -eq 0) { throw "Build required: missing dist/$notice" }
}
New-Item -ItemType Directory -Force stage, stage/qemu, installers | Out-Null
Copy-Item -Recurse dist,scripts,../../docs/user stage
Copy-Item (Get-Command node).Source stage/node.exe
Invoke-WebRequest 'https://qemu.weilnetz.de/w64/qemu-w64-setup-20261218.exe' -OutFile qemu.exe
if ((Get-FileHash qemu.exe -Algorithm SHA512).Hash -ne 'ce9e978ccf715a9cb987c7097ce7e99eb60567af771672eb215895943e89e3e0fa86dafa21394cd4dcfcb9b3f796515c43daa3dd1bef8983917bcc0466a6d2c8') { throw 'QEMU checksum mismatch' }
7z x qemu.exe -ostage/qemu -y | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'QEMU extraction failed' }
& ./stage/qemu/qemu-system-x86_64.exe --version
if ($LASTEXITCODE -ne 0) { throw 'QEMU runtime check failed' }
& ./stage/qemu/qemu-img.exe --version
if ($LASTEXITCODE -ne 0) { throw 'qemu-img failed' }
& ./stage/node.exe tests/packaged-qemu.mjs stage/qemu
if ($LASTEXITCODE -ne 0) { throw 'QEMU smoke test failed' }
Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/v$(node -p process.versions.node)/LICENSE" -OutFile stage/Node-LICENSE
& 'C:/Program Files (x86)/Inno Setup 6/ISCC.exe' packaging/windows.iss
if ($LASTEXITCODE -ne 0) { throw 'Compiler failed' }
