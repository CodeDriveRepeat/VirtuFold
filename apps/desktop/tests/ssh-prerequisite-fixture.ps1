$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/../packaging/ensure-ssh.ps1"
# All privileged boundaries are fixtures; never install a capability or change host policy.
function Reset-Fixture {
  $script:installed=$false; $script:admin=$true; $script:restart=$false
  $script:running=$false; $script:policy="port 22`nallowtcpforwarding yes`npermitopen any`ndisableforwarding no"
  $script:events=[Collections.Generic.List[string]]::new(); $script:rule=$null; $script:failStart=$false
  $script:configurationPresent=$true
}
function Test-VirtuFoldSshAdministrator { $script:admin }
function Test-VirtuFoldSshListener { $script:running }
function Get-Service {
  param($Name,$ErrorAction)
  if (!$script:installed) { return $null }
  $value=[pscustomobject]@{Status=$(if($script:running){'Running'}else{'Stopped'});StartType='Manual'}
  $value | Add-Member ScriptMethod WaitForStatus { param($status,$timeout) if (!$script:running) { throw 'fixture service not running' } }
  return $value
}
function Get-WindowsCapability { param([switch]$Online,$Name) [pscustomobject]@{State=$(if($script:installed){'Installed'}else{'NotPresent'})} }
function Add-WindowsCapability { param([switch]$Online,$Name) if($Name -ne 'OpenSSH.Server~~~~0.0.1.0'){throw 'Unexpected component'}; $script:events.Add('install');$script:installed=$true;[pscustomobject]@{RestartNeeded=$script:restart} }
function Get-CimInstance { param($ClassName,$Filter) [pscustomobject]@{PathName=(Join-Path $env:SystemRoot 'System32\OpenSSH\sshd.exe')} }
function Test-Path { param($LiteralPath,$PathType) if($LiteralPath -like '*\sshd_config'){return $script:configurationPresent};return $true }
function Copy-Item { param($LiteralPath,$Destination) if($LiteralPath -notlike '*\sshd_config_default' -or $Destination -notlike '*\sshd_config'){throw 'Unexpected config copy'};$script:configurationPresent=$true;$script:events.Add('copy-default') }
function Get-Item { param($LiteralPath) [pscustomobject]@{Attributes=0} }
function Invoke-VirtuFoldSshTool { param($Executable,$Arguments) $script:events.Add(($Arguments -join ' ')); if($Arguments[0] -eq '-T'){return $script:policy} }
function Get-NetFirewallRule { param($Name,$ErrorAction) if($Name -eq 'OpenSSH-Server-In-TCP'){if($script:installed){return [pscustomobject]@{Name=$Name}};return $null};return $script:rule }
function Disable-NetFirewallRule { param([Parameter(ValueFromPipeline=$true)]$InputObject) process{$script:events.Add('disable-new-default')} }
function New-NetFirewallRule {
  param($Name,$DisplayName,$Description,$Direction,$Action,$Protocol,$LocalPort,$Service,$Profile,$RemoteAddress)
  if($Profile -join ',' -ne 'Private,Domain' -or $RemoteAddress -ne 'LocalSubnet' -or $LocalPort -ne 22 -or $Service -ne 'sshd'){throw 'Firewall scope widened'}
  $script:events.Add('create-rule');$script:rule=[pscustomobject]@{Description=$Description;Enabled='True';Direction=$Direction;Action=$Action;Profile='Domain, Private'}
}
function Get-NetFirewallPortFilter { param([Parameter(ValueFromPipeline=$true)]$InputObject) process{[pscustomobject]@{LocalPort=22;Protocol='TCP'}} }
function Get-NetFirewallAddressFilter { param([Parameter(ValueFromPipeline=$true)]$InputObject) process{[pscustomobject]@{RemoteAddress='LocalSubnet'}} }
function Get-NetFirewallServiceFilter { param([Parameter(ValueFromPipeline=$true)]$InputObject) process{[pscustomobject]@{Service='sshd'}} }
function Remove-NetFirewallRule { param($Name,$ErrorAction) $script:events.Add('remove-rule');$script:rule=$null }
function Set-Service { param($Name,$StartupType,$ErrorAction) $script:events.Add('startup-'+$StartupType) }
function Start-Service { param($Name) $script:events.Add('start');if($script:failStart){throw 'fixture startup failure'};$script:running=$true }
function Stop-Service { param($Name,$ErrorAction) $script:events.Add('stop');$script:running=$false }
function Assert-True($condition,$message) { if(!$condition){throw $message} }
Reset-Fixture
Assert-True ((Ensure-VirtuFoldSshServer -CheckOnly) -eq 2 -and $script:events.Count -eq 0) 'Check-only mutated missing server'
$script:admin=$false
try { Ensure-VirtuFoldSshServer | Out-Null;throw 'expected failure' } catch { Assert-True ($_.Exception.Message -like '*Administrator approval*') 'Missing elevation not rejected' }
Assert-True ($script:events.Count -eq 0) 'Non-admin mutation'
Reset-Fixture
Assert-True ((Ensure-VirtuFoldSshServer) -eq 0) 'Fresh install failed'
Assert-True (($script:events -join ',') -eq 'install,disable-new-default,-A,-t,-T,create-rule,startup-Automatic,start') 'Incorrect installation sequence'
Assert-True ((Ensure-VirtuFoldSshServer -CheckOnly) -eq 0) 'Running service not detected'
$script:events.Clear()
Assert-True ((Ensure-VirtuFoldSshServer) -eq 0) 'Repeat setup failed'
Assert-True (!$script:events.Contains('install') -and !$script:events.Contains('disable-new-default') -and !$script:events.Contains('create-rule')) 'Existing component/rule was replaced'
$script:rule.Enabled='False';$script:events.Clear()
try { Ensure-VirtuFoldSshServer | Out-Null;throw 'expected failure' } catch { Assert-True ($_.Exception.Message -like '*firewall rule was changed*') 'Changed firewall rule not rejected' }
Assert-True (!$script:events.Contains('start') -and !$script:events.Contains('remove-rule')) 'Changed an existing firewall rule'
Reset-Fixture
$script:configurationPresent=$false
Assert-True ((Ensure-VirtuFoldSshServer) -eq 0 -and $script:events.Contains('copy-default')) 'Missing configuration did not use Windows default'
$script:events.Clear()
Assert-True ((Ensure-VirtuFoldSshServer) -eq 0 -and !$script:events.Contains('copy-default')) 'Existing configuration overwritten'
Reset-Fixture
$script:restart=$true
Assert-True ((Ensure-VirtuFoldSshServer) -eq 3010) 'Restart not reported'
Assert-True (!$script:events.Contains('start') -and !$script:events.Contains('create-rule')) 'Started an incomplete component'
Reset-Fixture
$script:installed=$true;$script:policy="port 22`nallowtcpforwarding no`npermitopen any"
try { Ensure-VirtuFoldSshServer | Out-Null;throw 'expected failure' } catch { Assert-True ($_.Exception.Message -like '*policy*') 'Existing policy not rejected' }
Assert-True (!$script:events.Contains('create-rule') -and !$script:events.Contains('start') -and !$script:events.Contains('disable-new-default')) 'Changed existing restricted server'
Reset-Fixture
$script:failStart=$true
try { Ensure-VirtuFoldSshServer | Out-Null;throw 'expected failure' } catch { Assert-True ($_.Exception.Message -like '*startup failure*') 'Wrong failure' }
Assert-True ($script:events.Contains('remove-rule') -and $script:events.Contains('startup-Manual') -and $script:events.Contains('stop')) 'Failed setup did not roll back owned changes'
Write-Output 'PASS SSH prerequisite: check-only, elevation, installation, restricted firewall, reuse, restart, policy rejection, rollback'
