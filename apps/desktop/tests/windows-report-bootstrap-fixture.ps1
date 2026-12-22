$ErrorActionPreference = 'Stop'
# All guest mutation boundaries are inert. Never register host tasks or write
# host ProgramData, registry, firewall, TPM state or service configuration.
$global:acceptanceFixtureEvents=[Collections.Generic.List[string]]::new()
$global:acceptanceFixturePhases=[Collections.Generic.List[string]]::new()
$global:acceptanceFixtureRejectRegistration=$false
function New-Item { param($ItemType,$Path,[switch]$Force) }
function Copy-Item { param($LiteralPath,$Destination,[switch]$Force) $global:acceptanceFixtureEvents.Add('copy-script') }
function Set-Content { param($LiteralPath,$Encoding,[Parameter(ValueFromPipeline=$true)]$Value) process{$global:acceptanceFixtureEvents.Add('status-log')} }
function Invoke-WebRequest { param($Uri,$Method,$Body,[switch]$UseBasicParsing,$TimeoutSec) $global:acceptanceFixturePhases.Add($Body) }
function New-ScheduledTaskAction {
 param($Execute,$Argument)
 if($Argument -notlike '*-TestId aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee*' -or $Argument -like '*-RegisterOnly*'){throw 'Task must run the actual reporter with its owned identity'}
 return [pscustomobject]@{Execute=$Execute;Argument=$Argument}
}
function New-ScheduledTaskTrigger { param([switch]$AtLogOn) if(!$AtLogOn){throw 'Expected logon trigger'};return [pscustomobject]@{Logon=$true} }
function New-ScheduledTaskPrincipal { param($UserId,$LogonType,$RunLevel) if($UserId -ne 'SYSTEM' -or $LogonType -ne 'ServiceAccount' -or $RunLevel -ne 'Highest'){throw 'Wrong guest task context'};return [pscustomobject]@{UserId=$UserId} }
function New-ScheduledTaskSettingsSet { param($MultipleInstances,$ExecutionTimeLimit) if($MultipleInstances -ne 'Queue' -or $ExecutionTimeLimit.TotalMinutes -ne 15){throw 'Setup logons must not discard the test-user trigger'};return [pscustomobject]@{Instances=$MultipleInstances} }
function Register-ScheduledTask { param($TaskName,$Action,$Trigger,$Principal,$Settings,[switch]$Force) if($global:acceptanceFixtureRejectRegistration){throw 'fixture registration failure'};$global:acceptanceFixtureEvents.Add('register') }
function Start-ScheduledTask { param($TaskName) $global:acceptanceFixtureEvents.Add('start') }
function Get-CimInstance { throw 'Bootstrap must not enter guest reporting on the host' }
function Set-ItemProperty { throw 'No host registry writes are allowed' }
$reporter=Join-Path $PSScriptRoot '../../../native/tests/windows-guest-report.ps1'
$callback='http://10.0.2.2:43210/'+('0'*64)
& $reporter -TestId 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' -ReportUri $callback -Bootstrap -RegisterOnly
if(!$global:acceptanceFixtureEvents.Contains('register') -or $global:acceptanceFixtureEvents.Contains('start') -or !$global:acceptanceFixturePhases.Contains('reporter-registered')){throw 'Specialize must register and defer until logon'}
$global:acceptanceFixtureEvents.Clear()
& $reporter -TestId 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' -ReportUri $callback -Bootstrap
if(!$global:acceptanceFixtureEvents.Contains('register') -or !$global:acceptanceFixtureEvents.Contains('start')){throw 'Legacy first-logon bootstrap must still start its reporter'}
$global:acceptanceFixtureRejectRegistration=$true
try { & $reporter -TestId 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' -ReportUri $callback -Bootstrap -RegisterOnly;throw 'Expected failure' }
catch { if($_.Exception.Message -notlike '*fixture registration failure*'){throw} }
if(!$global:acceptanceFixturePhases.Contains('bootstrap-error')){throw 'Registration failure must be observable'}
Write-Output 'PASS guest bootstrap: deferred logon, queued triggers, legacy startup, registration failure'
