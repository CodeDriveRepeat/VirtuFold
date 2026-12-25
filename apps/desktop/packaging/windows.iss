[Setup]
AppName=VirtuFold
AppVersion={#AppVersion}
VersionInfoVersion={#NumericVersion}
DefaultDirName={localappdata}\Programs\VirtuFold
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename=VirtuFold-{#AppVersion}-Windows-x64
Compression=lzma2/fast
[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
Source: "ensure-rdp.ps1"; Flags: dontcopy
Source: "ensure-ssh.ps1"; Flags: dontcopy
[Tasks]
Name: "login"; Description: "Open VirtuFold when I sign in"; Flags: unchecked
Name: "ssh"; Description: "Enable remote viewing: install/start Windows OpenSSH Server (administrator approval; Private/Domain local subnet)"; Flags: unchecked
[Icons]
Name: "{userprograms}\VirtuFold"; Filename: "{app}\node.exe"; Parameters: """{app}\scripts\installed-launcher.mjs"""; Flags: runminimized
Name: "{userstartup}\VirtuFold"; Filename: "{app}\node.exe"; Parameters: """{app}\scripts\installed-launcher.mjs"""; Tasks: login; Flags: runminimized

[Code]
var
  SshInformation: TOutputMsgWizardPage;

procedure InitializeWizard;
begin
  SshInformation := CreateOutputMsgPage(wpSelectTasks, 'Remote viewing with Windows OpenSSH',
    'Setup will request administrator approval for this optional Windows component.',
    'Setup installs Windows OpenSSH Server from Windows Update, starts sshd automatically and adds an SSH firewall rule for the local subnet on Private/Domain networks.' + #13#10#13#10 +
    'Use an existing Windows account password or authorized SSH key, not a Windows Hello PIN. SSH also provides normal account shell access. No accounts or passwords are created, and existing SSH authentication policies are preserved.' + #13#10#13#10 +
    'Public networks, router forwarding and Internet access are not enabled. Organization policies or existing SSH restrictions may require administrator help. OpenSSH and the firewall rule remain after VirtuFold uninstall because other applications may use them.' + #13#10#13#10 +
    'After setup, use Connect in VirtuFold to copy the SSH tunnel command and private VM viewing link. The host must remain signed in with VirtuFold running.');
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := (PageID = SshInformation.ID) and not WizardIsTaskSelected('ssh');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  PowerShellPath, ClientPath, Parameters: String;
  ExitCode: Integer;
begin
  Result := '';
  if WizardIsTaskSelected('ssh') then
  begin
    ExtractTemporaryFile('ensure-ssh.ps1');
    PowerShellPath := ExpandConstant('{sysnative}\WindowsPowerShell\v1.0\powershell.exe');
    Parameters := '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\ensure-ssh.ps1') + '"';
    Log('Requesting Windows SSH prerequisite elevation with ' + PowerShellPath);
    if not ShellExec('runas', PowerShellPath, Parameters, ExpandConstant('{tmp}'), SW_HIDE, ewWaitUntilTerminated, ExitCode) then
    begin
      Log('SSH prerequisite elevation failed: ' + IntToStr(ExitCode) + ': ' + SysErrorMessage(ExitCode));
      Result := 'Administrator approval for optional remote viewing was cancelled or failed (' + SysErrorMessage(ExitCode) + '). Retry, or go Back and deselect Enable remote viewing for local console access.';
    end
    else if ExitCode = 3010 then
    begin
      NeedsRestart := True;
      Result := 'Windows OpenSSH Server requires a restart. Restart Windows and rerun setup with Enable remote viewing selected.';
    end
    else if ExitCode <> 0 then
      Result := 'SSH setup failed. Check %TEMP%\VirtuFold-SshPrerequisite.log in the approving administrator account. Windows Update access, existing SSH policy or organization firewall policy may prevent setup. Retry, or go Back and deselect Enable remote viewing.';
    if Result <> '' then Exit;
  end;
  ClientPath := ExpandConstant('{sysnative}\mstsc.exe');
  if FileExists(ClientPath) then Exit;
  ExtractTemporaryFile('ensure-rdp.ps1');
  PowerShellPath := ExpandConstant('{sysnative}\WindowsPowerShell\v1.0\powershell.exe');
  Parameters := '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\ensure-rdp.ps1') + '"';
  // Elevate only the missing Windows component; VirtuFold itself remains per-user.
  if not ShellExec('runas', PowerShellPath, Parameters, ExpandConstant('{tmp}'), SW_HIDE, ewWaitUntilTerminated, ExitCode) then
  begin
    Result := 'VirtuFold needs the Windows Remote Desktop Connection client. Administrator approval to install it was cancelled or failed. Rerun setup and approve this prerequisite.';
    Exit;
  end;
  if ExitCode = 3010 then
    NeedsRestart := True
  else if (ExitCode <> 0) or not FileExists(ClientPath) then
    Result := 'Remote Desktop Connection could not be installed. Check the Microsoft download connection and the file %TEMP%\VirtuFold-RdpPrerequisite.log, then rerun setup.';
end;
