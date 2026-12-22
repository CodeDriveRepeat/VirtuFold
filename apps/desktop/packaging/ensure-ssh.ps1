param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$env:PSModulePath = (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\Modules') + ';' + $env:PSModulePath

# Windows Update services this component; never download a third-party daemon.
# https://learn.microsoft.com/windows-server/administration/openssh/openssh_install_firstuse
function Test-VirtuFoldSshAdministrator {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
function Invoke-VirtuFoldSshTool {
  param([string]$Executable,[string[]]$Arguments)
  $output = & $Executable @Arguments 2>&1
  if ($LASTEXITCODE -ne 0) { throw "OpenSSH validation failed ($LASTEXITCODE). Check the OpenSSH event log and existing sshd_config." }
  return ($output | Out-String)
}
function Test-VirtuFoldSshListener {
  $definition = Get-CimInstance Win32_Service -Filter "Name = 'sshd'"
  return [bool]@(Get-NetTCPConnection -LocalPort 22 -State Listen -ErrorAction SilentlyContinue | Where-Object {
    $_.OwningProcess -eq $definition.ProcessId -and $_.LocalAddress -notin @('127.0.0.1','::1')
  }).Count
}
function Ensure-VirtuFoldSshServer {
  param([switch]$CheckOnly)
  $service = Get-Service -Name sshd -ErrorAction SilentlyContinue
  if ($CheckOnly) {
    if ($service -and $service.Status -eq 'Running') { return 0 }
    return 2
  }
  if (!(Test-VirtuFoldSshAdministrator)) { throw 'Administrator approval is required to install/configure Windows OpenSSH Server.' }
  $capability = Get-WindowsCapability -Online -Name 'OpenSSH.Server~~~~0.0.1.0'
  $ruleCreated = $false
  $serviceChanged = $false
  $ruleName = 'VirtuFold-OpenSSH-LocalSubnet'
  $originalStatus = if ($service) { [string]$service.Status } else { 'Stopped' }
  $originalStart = if ($service) { [string]$service.StartType } else { 'Manual' }
  try {
    if ($capability.State -ne 'Installed') {
      $existingDefaultRule = Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue
      $installation = Add-WindowsCapability -Online -Name 'OpenSSH.Server~~~~0.0.1.0'
      # Disable only the broad default rule created by this new feature install.
      if (!$existingDefaultRule) { Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue | Disable-NetFirewallRule | Out-Null }
      if ($installation.RestartNeeded) { return 3010 }
    }
    $sshd = Join-Path $env:SystemRoot 'System32\OpenSSH\sshd.exe'
    $keygen = Join-Path $env:SystemRoot 'System32\OpenSSH\ssh-keygen.exe'
    if (!(Test-Path -LiteralPath $sshd -PathType Leaf)) { throw 'Windows OpenSSH Server files are missing. Repair the Windows optional feature and retry.' }
    $definition = Get-CimInstance Win32_Service -Filter "Name = 'sshd'"
    if ($definition.PathName.Trim('"') -ine $sshd) { throw 'The existing sshd service uses a custom executable or arguments. Configure it separately; VirtuFold will not replace it.' }
    $directory = Join-Path $env:ProgramData 'ssh'
    if (!(Test-Path -LiteralPath $directory)) { New-Item -ItemType Directory -Path $directory | Out-Null }
    if ((Get-Item -LiteralPath $directory).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Refusing an SSH configuration directory that is a link.' }
    $configuration = Join-Path $directory 'sshd_config'
    if ((Test-Path -LiteralPath $configuration) -and ((Get-Item -LiteralPath $configuration).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Refusing an SSH configuration file that is a link.' }
    if (!(Test-Path -LiteralPath $configuration)) { Copy-Item -LiteralPath (Join-Path $env:SystemRoot 'System32\OpenSSH\sshd_config_default') -Destination $configuration }
    # Preserve existing configuration, authentication, account restrictions and keys.
    Invoke-VirtuFoldSshTool $keygen @('-A') | Out-Null
    Invoke-VirtuFoldSshTool $sshd @('-t') | Out-Null
    $effective = Invoke-VirtuFoldSshTool $sshd @('-T')
    if ($effective -notmatch '(?m)^port 22\r?$' -or $effective -notmatch '(?m)^allowtcpforwarding (yes|local)\r?$' -or $effective -match '(?m)^disableforwarding yes\r?$' -or $effective -notmatch '(?m)^permitopen (any|127\.0\.0\.1:\*|127\.0\.0\.1:1422)\r?$') {
      throw 'Existing SSH policy does not allow standard port 22 / loopback forwarding. Ask the SSH administrator to permit it; existing policy was preserved.'
    }
    $rule = Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue
    if ($rule) {
      $ports = $rule | Get-NetFirewallPortFilter
      $addresses = $rule | Get-NetFirewallAddressFilter
      $services = $rule | Get-NetFirewallServiceFilter
      if ($rule.Description -ne 'VirtuFold optional remote viewing: Windows SSH, local subnet only.' -or $rule.Enabled -ne 'True' -or $rule.Direction -ne 'Inbound' -or $rule.Action -ne 'Allow' -or [string]$rule.Profile -ne 'Domain, Private' -or $ports.LocalPort -ne '22' -or $ports.Protocol -ne 'TCP' -or [string]$addresses.RemoteAddress -ne 'LocalSubnet' -or $services.Service -ne 'sshd') {
        throw 'The VirtuFold SSH firewall rule was changed or disabled. Review it in Windows Defender Firewall before retrying; no existing rule was overwritten.'
      }
    } else {
      New-NetFirewallRule -Name $ruleName -DisplayName 'VirtuFold remote viewing (SSH, local subnet)' -Description 'VirtuFold optional remote viewing: Windows SSH, local subnet only.' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 22 -Service sshd -Profile Private,Domain -RemoteAddress LocalSubnet | Out-Null
      $ruleCreated = $true
    }
    $serviceChanged = $true
    Set-Service -Name sshd -StartupType Automatic
    Start-Service -Name sshd
    (Get-Service -Name sshd).WaitForStatus('Running',[TimeSpan]::FromSeconds(20))
    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    while (!(Test-VirtuFoldSshListener)) {
      if ([DateTime]::UtcNow -ge $deadline) { throw 'sshd is not listening on network port 22. Check ListenAddress, port conflicts and Windows OpenSSH event logs.' }
      Start-Sleep -Milliseconds 250
    }
    Write-Host 'Windows OpenSSH Server runs automatically. Private/Domain local-subnet SSH access is configured. Use an existing Windows account password or authorized SSH key, not a Windows Hello PIN. Existing SSH policies/firewall rules were preserved. OpenSSH remains after VirtuFold uninstall.'
    return 0
  } catch {
    $failure = $_
    if ($ruleCreated) { Remove-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue }
    if ($serviceChanged) {
      if ($originalStatus -ne 'Running') { Stop-Service -Name sshd -ErrorAction SilentlyContinue }
      Set-Service -Name sshd -StartupType $originalStart -ErrorAction SilentlyContinue
    }
    # Retain installed Windows files and host keys for retry; never remove keys.
    throw $failure
  }
}
if ($MyInvocation.InvocationName -ne '.') {
  try { exit (Ensure-VirtuFoldSshServer -CheckOnly:$CheckOnly) }
  catch {
    $_.Exception.Message | Set-Content -LiteralPath (Join-Path ([IO.Path]::GetTempPath()) 'VirtuFold-SshPrerequisite.log')
    Write-Error $_.Exception.Message
    exit 1
  }
}
