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
[Tasks]
Name: "login"; Description: "Open VirtuFold when I sign in"; Flags: unchecked
[Icons]
Name: "{userprograms}\VirtuFold"; Filename: "{app}\node.exe"; Parameters: """{app}\scripts\serve.mjs"""; Flags: runminimized
Name: "{userstartup}\VirtuFold"; Filename: "{app}\node.exe"; Parameters: """{app}\scripts\serve.mjs"""; Tasks: login; Flags: runminimized
