param([ValidateRange(1,32)][int]$Jobs = 8)
$ErrorActionPreference = 'Stop'
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$cache = Join-Path $repository '.native-build'
$pins = @{
    'qemu-11.2' = '88504569ca0b866453260fbc01f7990bbbf40b47'
    'ms-tpm-20-ref' = 'ee21db0a941decd3cac67925ea3310873af60ab3'
    vcpkg = 'e4e116f290dc08017df15ff8e200d7e237597c14'
}
foreach ($source in $pins.Keys) {
    $revision = & git -C (Join-Path $cache $source) rev-parse HEAD
    if ($LASTEXITCODE -ne 0 -or $revision -ne $pins[$source]) {
        throw "Missing or unexpected source revision for $source. See native/README.md."
    }
}
Push-Location $repository
try {
    & node native/build/prepare-sources.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Preparing native sources failed.' }
    & cmake -S native/tpm -B .native-build/tpm-build -G 'Visual Studio 17 2022' -A x64 "-DTPM_SOURCE=$cache/ms-tpm-20-ref" "-DOPENSSL_ROOT_DIR=$cache/vcpkg/installed/x64-windows-static"
    if ($LASTEXITCODE -ne 0) { throw 'Configuring the TPM library failed.' }
    & cmake --build .native-build/tpm-build --config Release --parallel $Jobs
    if ($LASTEXITCODE -ne 0) { throw 'Building the TPM library failed.' }
    & node native/tests/tpm-library.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Native TPM library checks failed.' }
    $qemuBuild = Join-Path $cache 'qemu-11.2-build'
    [IO.Directory]::CreateDirectory($qemuBuild) | Out-Null
    $bash = Join-Path $cache 'msys64/usr/bin/bash.exe'
    if (-not (Test-Path -LiteralPath $bash)) { throw 'The isolated MSYS2 UCRT64 toolchain is missing.' }
    # Supply the directory as an argument, never interpolate a Windows path into
    # shell source. MSYS2 converts this argument for its own shell.
    $oldSubsystem = $env:MSYSTEM
    $env:MSYSTEM = 'UCRT64'
    try {
        & $bash -lc 'cd "$1" && ../qemu-11.2/configure --target-list=x86_64-softmmu --enable-whpx --enable-tpm --enable-gtk --enable-slirp --enable-gnutls --disable-docs --disable-werror --disable-rust --disable-guest-agent > configure.log 2>&1 && ninja -j"$2" qemu-system-x86_64.exe qemu-img.exe > build.log 2>&1' 'virtufold-build' ($qemuBuild.Replace('\','/')) $Jobs
        if ($LASTEXITCODE -ne 0) { throw "QEMU build failed; inspect $qemuBuild/configure.log and build.log." }
    } finally { $env:MSYSTEM = $oldSubsystem }
    & node native/tests/qemu-tpm.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Native QEMU TPM device checks failed.' }
} finally { Pop-Location }
