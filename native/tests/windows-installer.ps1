param(
  [Parameter(Mandatory=$true)][ValidateSet('install','launch','stop','stop-guest','uninstall')][string]$Action,
  [Parameter(Mandatory=$true)][string]$Evidence
)
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$testRoot = [IO.Path]::GetFullPath((Join-Path $repo 'apps/desktop/test-evidence'))
$Evidence = [IO.Path]::GetFullPath($Evidence)
if ((Split-Path -Parent $Evidence) -ne $testRoot -or (Split-Path -Leaf $Evidence) -notmatch '^windows-installer-[a-f0-9-]{36}$') { throw 'Refusing an unowned installer test directory' }
if ((Get-Item -LiteralPath $Evidence).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Installer evidence must not be a link' }
$request = Get-Content -LiteralPath (Join-Path $Evidence 'request.json') -Raw | ConvertFrom-Json
$app = Join-Path $Evidence 'application'
$registry = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\VirtuFold_is1'
$shortcut = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\VirtuFold.lnk'
$startup = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\VirtuFold.lnk'
$normalApp = Join-Path $env:LOCALAPPDATA 'Programs\VirtuFold'
function Save-Result($Name,$Value) { $Value | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $Evidence $Name) -Encoding utf8 }
function Normal-App-State {
  if (!(Test-Path -LiteralPath $normalApp)) { return @() }
  return @(Get-ChildItem -LiteralPath $normalApp | Sort-Object Name | ForEach-Object { [pscustomobject]@{Name=$_.Name;Length=$_.Length;Modified=$_.LastWriteTimeUtc.ToString('o')} })
}
function Assert-Registration {
  $entry = Get-ItemProperty -LiteralPath $registry
  if ([IO.Path]::GetFullPath($entry.InstallLocation).TrimEnd('\') -ne $app.TrimEnd('\')) { throw 'Installer registration no longer belongs to this test' }
}
function Shortcut-Info {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($shortcut)
  try { return [pscustomobject]@{Target=$link.TargetPath;Arguments=$link.Arguments;WorkingDirectory=$link.WorkingDirectory} }
  finally { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($link); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell) }
}
function Assert-Shortcut {
  $info = Shortcut-Info
  if ($info.Target -ne (Join-Path $app 'node.exe') -or $info.Arguments -ne ('"' + (Join-Path $app 'scripts\installed-launcher.mjs') + '"')) { throw 'Shortcut no longer belongs to the installed test application' }
}
if ($Action -eq 'install') {
  $principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
  if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run installation acceptance as the ordinary desktop user, not an elevated administrator' }
  foreach ($key in @($registry,'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\VirtuFold_is1','HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\VirtuFold_is1')) { if (Test-Path -LiteralPath $key) { throw 'A registered VirtuFold installation already exists; isolated registration acceptance is blocked' } }
  if ((Test-Path -LiteralPath $app) -or (Test-Path -LiteralPath $shortcut) -or (Test-Path -LiteralPath $startup)) { throw 'A test destination or shortcut already exists; nothing will be overwritten' }
  if (!(Test-Path -LiteralPath (Join-Path $env:SystemRoot 'System32\mstsc.exe'))) { throw 'This test requires the existing RDP client; missing-component elevation needs separate acceptance' }
  $installer = [IO.Path]::GetFullPath($request.installer)
  if (!(Split-Path -Parent $installer).StartsWith((Join-Path $repo 'apps\desktop\installers\'),[StringComparison]::OrdinalIgnoreCase)) { throw 'Installer is outside the local candidate directory' }
  if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant() -ne $request.installerSha256) { throw 'Candidate hash changed' }
  Save-Result 'before.json' ([ordered]@{normalApp=$normalApp;normalAppState=@(Normal-App-State);registeredBefore=$false;shortcutBefore=$false;startupBefore=$false;rdpAlreadyPresent=$true;administrator=$false})
  $arguments = @('/VERYSILENT','/SUPPRESSMSGBOXES','/SP-','/NORESTART','/RESTARTEXITCODE=3010',('/DIR="' + $app + '"'),'/TASKS=""','/MERGETASKS="!login"',('/LOG="' + (Join-Path $Evidence 'install.log') + '"'))
  if ($request.enableSsh) {
    # Explicit user-authorized live branch: Windows UAC is handled by the user.
    $arguments = @('/VERYSILENT','/SUPPRESSMSGBOXES','/SP-','/NORESTART','/RESTARTEXITCODE=3010',('/DIR="' + $app + '"'),'/TASKS="ssh"',('/LOG="' + (Join-Path $Evidence 'install.log') + '"'))
  }
  $setup = Start-Process -FilePath $installer -ArgumentList $arguments -WindowStyle Hidden -PassThru
  $setupTimeout = if ($request.enableSsh) { 1440000 } else { 180000 }
  if (!$setup.WaitForExit($setupTimeout)) { throw 'Setup exceeded its bounded wait; retain evidence and inspect its exact process before recovery' }
  if ($setup.ExitCode -ne 0) { throw "Setup failed or requires restart: $($setup.ExitCode)" }
  if ($request.enableSsh) {
    $sshService = Get-Service -Name sshd -ErrorAction SilentlyContinue
    Save-Result 'ssh-installed.json' ([ordered]@{service=$sshService.Name;status=[string]$sshService.Status;startType=[string]$sshService.StartType;nativeSetupExecuted=$true})
  }
  Assert-Registration
  Assert-Shortcut
  if (Test-Path -LiteralPath $startup) { throw 'Unchecked sign-in task unexpectedly created a startup shortcut' }
  Save-Result 'installed.json' ([ordered]@{setupExitCode=$setup.ExitCode;app=$app;shortcut=(Shortcut-Info);registered=$true;startupCreated=$false;installerSha256=$request.installerSha256})
  Write-Output 'Actual Windows Setup completed; per-user registration and shortcut verified'
} elseif ($Action -eq 'launch') {
  Assert-Registration
  Assert-Shortcut
  $env:VIRTUFOLD_INSTALL_TEST_EVIDENCE = $Evidence
  $env:VIRTUFOLD_PORT = [string]$request.port
  $env:NODE_OPTIONS = '--import "' + ([Uri](Join-Path $Evidence 'capture-hook.mjs')).AbsoluteUri + '"'
  $env:PATH = "$env:SystemRoot\System32;$env:SystemRoot"
  Start-Process -FilePath $shortcut -WindowStyle Hidden
  Write-Output 'Invoked the installed Start menu shortcut with isolated test home and browser handoff capture'
} elseif ($Action -eq 'stop-guest') {
  $vm = Get-Content -LiteralPath (Join-Path $Evidence 'owned-vm.json') -Raw | ConvertFrom-Json
  if ($vm.id -notmatch '^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$') { throw 'Invalid owned guest identity' }
  $profile = Get-Content -LiteralPath (Join-Path $Evidence ('home\VMs\VirtuFold\' + $vm.id + '\machine.json')) -Raw | ConvertFrom-Json
  if ($profile.id -ne $vm.id) { throw 'Guest profile ownership changed' }
  $all = @(Get-CimInstance Win32_Process)
  $guests = @($all | Where-Object { $_.Name -eq 'qemu-system-x86_64.exe' -and $_.CommandLine -match ('(?:^|\s)-uuid\s+"?' + $vm.id + '(?:"|\s|$)') })
  if ($guests.Count -gt 1) { throw 'Ambiguous guest identity' }
  foreach ($guest in $guests) {
    $parent = $all | Where-Object ProcessId -eq $guest.ParentProcessId
    if ($guest.ExecutablePath -ne (Join-Path $app 'qemu\qemu-system-x86_64.exe') -or $parent.ExecutablePath -ne (Join-Path $app 'node.exe') -or !$parent.CommandLine.Contains((Join-Path $app 'scripts\supervisor.mjs'))) { throw 'Refusing to stop a guest not owned by the installed test supervisor' }
    $process = Get-Process -Id $guest.ProcessId
    Stop-Process -Id $guest.ProcessId -Force
    if (!$process.WaitForExit(10000)) { throw 'Owned blank firmware guest has not stopped' }
  }
  Write-Output 'Stopped only the identified blank firmware test guest'
} elseif ($Action -eq 'stop') {
  $launch = Get-Content -LiteralPath (Join-Path $Evidence 'launch.private.json') -Raw | ConvertFrom-Json
  $owned = Get-CimInstance Win32_Process -Filter "ProcessId=$($launch.pid)"
  if ($owned) {
    if ($owned.ExecutablePath -ne (Join-Path $app 'node.exe') -or !$owned.CommandLine.Contains((Join-Path $app 'scripts\serve.mjs')) -or [Math]::Abs(($owned.CreationDate.ToUniversalTime() - [DateTime]::Parse($launch.startedAt).ToUniversalTime()).TotalSeconds) -gt 15) { throw 'Refusing to stop a process whose identity changed' }
    $ownedProcess = Get-Process -Id $owned.ProcessId
    Stop-Process -Id $owned.ProcessId -Force
    if (!$ownedProcess.WaitForExit(10000)) { throw 'Installed test service has not stopped' }
  }
  Write-Output 'Stopped only the identified installed test service'
} else {
  Assert-Registration
  Assert-Shortcut
  $running = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object ExecutablePath -eq (Join-Path $app 'node.exe'))
  if ($running.Count) { throw 'Stop the owned test service before uninstalling' }
  $uninstaller = Join-Path $app 'unins000.exe'
  $process = Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/LOG="' + (Join-Path $Evidence 'uninstall.log') + '"')) -WindowStyle Hidden -PassThru
  if (!$process.WaitForExit(120000) -or $process.ExitCode -ne 0) { throw 'Uninstall did not complete successfully' }
  if ((Test-Path -LiteralPath $registry) -or (Test-Path -LiteralPath $shortcut) -or (Test-Path -LiteralPath $startup)) { throw 'Installer registration or shortcut remains after uninstall' }
  if (Test-Path -LiteralPath (Join-Path $app 'node.exe')) { throw 'Installed app executable remains after uninstall' }
  $before = Get-Content -LiteralPath (Join-Path $Evidence 'before.json') -Raw | ConvertFrom-Json
  $preserved = (ConvertTo-Json @($before.normalAppState) -Depth 5 -Compress) -eq (ConvertTo-Json @(Normal-App-State) -Depth 5 -Compress)
  if (!$preserved) { throw 'The original app directory changed during the test; inspect evidence' }
  Save-Result 'uninstalled.json' ([ordered]@{exitCode=$process.ExitCode;registrationRemoved=$true;shortcutRemoved=$true;normalAppDirectoryPreserved=$true})
  Write-Output 'Actual uninstaller completed; test registration and shortcut removed; original app folder preserved'
}
