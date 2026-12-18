# Read-only capability probe. No feature changes or VM creation.
$ErrorActionPreference = 'Stop'
function Probe($name, $action) {
  try { [pscustomobject]@{ Name=$name; Status='Observed'; Data=(& $action) } }
  catch { [pscustomobject]@{ Name=$name; Status='Unavailable'; Data=$_.Exception.Message } }
}
$results = @(
  Probe 'OS' { Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,BuildNumber,OSArchitecture }
  Probe 'CPU' { Get-CimInstance Win32_Processor | Select-Object Name,VirtualizationFirmwareEnabled,SecondLevelAddressTranslationExtensions }
  Probe 'Hypervisor' { Get-CimInstance Win32_ComputerSystem | Select-Object HypervisorPresent }
  Probe 'Features' { foreach($f in @('HypervisorPlatform','VirtualMachinePlatform','Microsoft-Hyper-V-All')) { try { Get-WindowsOptionalFeature -Online -FeatureName $f | Select-Object FeatureName,State } catch { [pscustomobject]@{FeatureName=$f;State='Unknown';Error=$_.Exception.Message} } } }
  Probe 'VBS' { Get-CimInstance -Namespace root/Microsoft/Windows/DeviceGuard -ClassName Win32_DeviceGuard | Select-Object VirtualizationBasedSecurityStatus,SecurityServicesRunning }
  Probe 'SecureBoot' { Confirm-SecureBootUEFI }
  Probe 'Services' { Get-Service -Name vmcompute,hns -ErrorAction Stop | Select-Object Name,Status,StartType }
  Probe 'Libraries' { foreach($n in @('WinHvPlatform.dll','computecore.dll','computenetwork.dll')) { $p=Join-Path $env:SystemRoot "System32\$n"; [pscustomobject]@{Name=$n;Present=(Test-Path -LiteralPath $p)} } }
)
[pscustomobject]@{ Timestamp=(Get-Date).ToUniversalTime().ToString('o'); Results=$results; Qualification='NOT RUN'; Note='Presence does not establish API access or VM support' } | ConvertTo-Json -Depth 8
