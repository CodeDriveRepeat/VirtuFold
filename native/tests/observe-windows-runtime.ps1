param([Parameter(Mandatory=$true)][string]$EvidenceDirectory)
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$evidence = [IO.Path]::GetFullPath($EvidenceDirectory)
$parent = Join-Path $repo 'apps/desktop/test-evidence'
if ([IO.Path]::GetDirectoryName($evidence) -ne $parent -or [IO.Path]::GetFileName($evidence) -notmatch '^windows11-[a-f0-9-]{36}$') { throw 'Not an owned Windows acceptance directory' }
$identity = Get-Content -LiteralPath (Join-Path $evidence 'identity.json') -Raw | ConvertFrom-Json
if ($identity.id -notmatch '^[a-f0-9-]{36}$') { throw 'Invalid acceptance identity' }
$binary = Join-Path $repo '.native-build/qemu-11.2-build/qemu-system-x86_64.exe'
$ownedProcesses = @(Get-CimInstance Win32_Process -Filter "Name='qemu-system-x86_64.exe'" | Where-Object { $_.CommandLine -match ('-uuid\s+' + [regex]::Escape($identity.id) + '(\s|$)') })
if ($ownedProcesses.Count -ne 1 -or $ownedProcesses[0].ExecutablePath -ne $binary) { throw 'Expected one exact owned QEMU process' }
$owner = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $ownedProcesses[0].ParentProcessId)
if ($owner.CommandLine -notmatch 'native[\\/]tests[\\/]windows-install.mjs') { throw 'Unexpected acceptance supervisor' }
$command = $ownedProcesses[0].CommandLine
if ($command -notmatch '-accel\s+(whpx|tcg)(\s|$)') { throw 'Acceptance accelerator options differ from the production profile' }
$accelerator = $Matches[1]
$controller = if ($command -match 'nvme,drive=os') { 'nvme' } elseif ($command -match 'ide-hd,drive=os,bus=storage.0') { 'sata' } else { throw 'Unrecognized OS storage controller' }
if ($command -notmatch '-machine\s+q35(?:\s|$)' -or $command -notmatch '-device\s+tpm-crb,tpmdev=vtpm(?:\s|$)' -or $command -notmatch 'uefi-vars-x64,jsonfile=vars.json,force-secure-boot=on,use-pio=on') { throw 'Acceptance must use the production q35, CRB and PIO firmware configuration' }
$expectedCpu = if ($accelerator -eq 'whpx') { 'host' } else { 'max' }
if ($command -notmatch ('-cpu\s+' + $expectedCpu + '(?:\s|$)')) { throw 'Acceptance CPU differs from the production profile' }
if ($command -notmatch '(?:^|\s)-L\s+(?:"([^"]+)"|(\S+))') { throw 'Acceptance ROM directory is missing' }
$romDirectory = if ($Matches[1]) { $Matches[1] } else { $Matches[2] }
$sources = @{
 'qemu-system-x86_64.exe' = '.native-build/qemu-11.2-build/qemu-system-x86_64.exe'
 'virtufold-tpm.dll' = '.native-build/tpm-build/Release/virtufold-tpm.dll'
 'share/virtufold-secure-code.fd' = '.native-build/edk2-pv/Build/OvmfX64/RELEASE_VS2022/FV/OVMF.fd'
 'share/virtufold-secure-vars.json' = '.native-build/firmware/secure-vars-pv.json'
}
$files = @{}
foreach ($name in $sources.Keys) { $files[$name] = (Get-FileHash -LiteralPath (Join-Path $repo $sources[$name]) -Algorithm SHA256).Hash.ToLowerInvariant() }
foreach ($name in @('efi-e1000e.rom','vgabios-stdvga.bin','kvmvapic.bin')) { $files['share/'+$name] = (Get-FileHash -LiteralPath (Join-Path $romDirectory $name) -Algorithm SHA256).Hash.ToLowerInvariant() }
$observation = @{ version=1; id=$identity.id; observedAt=[DateTime]::UtcNow.ToString('o'); accelerator=$accelerator; controller=$controller; cpu=$expectedCpu; machine='q35'; tpm='tpm-crb'; variableTransport='pio'; romDirectory=$romDirectory; files=$files; scope='Unsigned local observation of exactly owned live acceptance process' }
$observation | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $evidence 'host-observation.json') -Encoding UTF8
@{ id=$identity.id; accelerator=$accelerator; controller=$controller } | ConvertTo-Json -Compress
