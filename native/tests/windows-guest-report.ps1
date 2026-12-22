# Runs only inside an exactly owned disposable Windows acceptance guest.
param([string]$TestId,[string]$ReportUri,[switch]$Bootstrap,[switch]$RegisterOnly)
$ErrorActionPreference = 'Stop'
if ($RegisterOnly -and !$Bootstrap) { throw 'RegisterOnly requires bootstrap mode.' }
if ($ReportUri -and (([uri]$ReportUri).Scheme -ne 'http' -or ([uri]$ReportUri).Host -ne '10.0.2.2' -or ([uri]$ReportUri).AbsolutePath -notmatch '^/[a-f0-9]{64}$')) { throw 'Invalid private test callback.' }
function Write-TestPhase([string]$Phase) {
    if ($ReportUri) { try { Invoke-WebRequest $ReportUri -Method Post -Body $Phase -UseBasicParsing -TimeoutSec 5 | Out-Null } catch {} }
}
if ($TestId) {
    if ($TestId -notmatch '^[a-f0-9-]{36}$') { throw 'Invalid acceptance identity.' }
    $testIdentity = @{ id = $TestId }
} else {
    $media = Get-PSDrive -PSProvider FileSystem | Where-Object { Test-Path -LiteralPath (Join-Path $_.Root 'virtufold-test-media.json') } | Select-Object -First 1
    if (-not $media) { throw 'Acceptance report media is missing.' }
    $testIdentity = Get-Content -LiteralPath (Join-Path $media.Root 'virtufold-test-media.json') -Raw | ConvertFrom-Json
}
$localDirectory = 'C:\ProgramData\VirtuFoldAcceptance'
New-Item -ItemType Directory -Path $localDirectory -Force | Out-Null
$localScript = Join-Path $localDirectory 'guest-report.ps1'
if ([IO.Path]::GetFullPath($PSCommandPath) -ne [IO.Path]::GetFullPath($localScript)) { Copy-Item -LiteralPath $PSCommandPath -Destination $localScript -Force }
if ($Bootstrap) {
    try {
        Write-TestPhase 'bootstrap-started'
        $powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $action = New-ScheduledTaskAction -Execute $powershell -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$localScript`" -TestId $($testIdentity.id) -ReportUri `"$ReportUri`""
        $trigger = New-ScheduledTaskTrigger -AtLogOn
        $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
        $settings = New-ScheduledTaskSettingsSet -MultipleInstances Queue -ExecutionTimeLimit ([TimeSpan]::FromMinutes(15))
        Register-ScheduledTask -TaskName 'VirtuFold Acceptance Report' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
        Write-TestPhase 'reporter-registered'
        'Registered acceptance reporter at logon.' | Set-Content -LiteralPath (Join-Path $localDirectory 'bootstrap-status.log')
        if (!$RegisterOnly) { Start-ScheduledTask -TaskName 'VirtuFold Acceptance Report' }
    } catch { $_.Exception.Message | Set-Content -LiteralPath (Join-Path $localDirectory 'bootstrap-status.log'); Write-TestPhase 'bootstrap-error'; throw }
    return
}
# Setup can log on a temporary account before OOBE completes. Such a trigger
# must not produce a final report or consume the actual test user's later logon.
$loginDeadline = (Get-Date).AddSeconds(20)
do {
    $loggedOnUser = (Get-CimInstance Win32_ComputerSystem).UserName
    if ($loggedOnUser -match '\\VirtuFoldTest$') { break }
    Start-Sleep -Seconds 2
} while ((Get-Date) -lt $loginDeadline)
if ($loggedOnUser -notmatch '\\VirtuFoldTest$') { Write-TestPhase 'login-pending'; return }
Write-TestPhase 'reporter-started'
$report = [ordered]@{ id = $testIdentity.id; errors = @() }
try { $report.secureBoot = [bool](Confirm-SecureBootUEFI) } catch { $report.errors += $_.Exception.Message }
try {
    Write-TestPhase 'tpm-query'
    $deadline = (Get-Date).AddMinutes(3)
    do { $tpm = Get-Tpm; if ($tpm.TpmReady) { break }; Start-Sleep -Seconds 3 } while ((Get-Date) -lt $deadline)
    $report.tpmPresent = $tpm.TpmPresent
    $report.tpmReady = $tpm.TpmReady
    $report.tpmSpec = (Get-CimInstance -Namespace 'root/CIMV2/Security/MicrosoftTpm' -ClassName Win32_Tpm).SpecVersion
} catch { $report.errors += $_.Exception.Message }
try {
    $previouslyDenied = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server').fDenyTSConnections
    Set-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server' -Name fDenyTSConnections -Value 0
    Set-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server\WinStations\RDP-Tcp' -Name UserAuthentication -Value 1
    Enable-NetFirewallRule -Name 'RemoteDesktop-UserMode-In-TCP'
    Set-NetFirewallRule -Name 'RemoteDesktop-UserMode-In-TCP' -Profile Any
    Start-Service -Name TermService
    if ($previouslyDenied) { Restart-Service -Name TermService -Force }
    $report.rdpEnabled = ((Get-Service TermService).Status -eq 'Running') -and ((Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server').fDenyTSConnections -eq 0)
    $report.rdpNlaRequired = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server\WinStations\RDP-Tcp').UserAuthentication -eq 1
    $certificateDeadline = (Get-Date).AddSeconds(30)
    do { $certificate = Get-ChildItem 'Cert:\LocalMachine\Remote Desktop' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($certificate) { break }; Start-Sleep -Seconds 2 } while ((Get-Date) -lt $certificateDeadline)
    if ($certificate) {
        $hasher = [Security.Cryptography.SHA256]::Create()
        try { $report.rdpCertificateSha256 = [BitConverter]::ToString($hasher.ComputeHash($certificate.RawData)).Replace('-', '') } finally { $hasher.Dispose() }
    }
} catch { $report.errors += $_.Exception.Message }
$os = Get-CimInstance Win32_OperatingSystem
$report.osCaption = $os.Caption
$report.osBuild = $os.BuildNumber
$report.displayVersion = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').DisplayVersion
$report.bootTime = $os.LastBootUpTime.ToUniversalTime().ToString('o')
$report.user = (Get-CimInstance Win32_ComputerSystem).UserName
$report.runAs = $env:USERNAME
$report.addresses = @(Get-NetIPAddress -AddressFamily IPv4 | Where-Object IPAddress -NotLike '127.*' | Select-Object -ExpandProperty IPAddress)
try { $report.externalHttpsStatus = [int](Invoke-WebRequest 'https://example.com' -UseBasicParsing -TimeoutSec 30).StatusCode } catch { $report.errors += $_.Exception.Message }
Write-TestPhase 'desktop-wait'
$deadline = (Get-Date).AddMinutes(3)
while (-not (Get-Process explorer -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 2 }
$report.desktopExplorerRunning = [bool](Get-Process explorer -ErrorAction SilentlyContinue)
$report | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $localDirectory 'guest-report.json') -Encoding UTF8
if ($ReportUri) { try { Invoke-WebRequest $ReportUri -Method Post -Body ($report | ConvertTo-Json -Depth 4 -Compress) -ContentType 'application/json' -UseBasicParsing -TimeoutSec 10 | Out-Null } catch {} }
$serial = New-Object System.IO.Ports.SerialPort 'COM1', 115200, 'None', 8, 'One'
try {
    $serial.WriteTimeout = 10000
    $serial.Open()
    $serial.WriteLine(($report | ConvertTo-Json -Depth 4 -Compress))
    $serial.BaseStream.Flush()
} catch {} finally { $serial.Close(); $serial.Dispose() }
