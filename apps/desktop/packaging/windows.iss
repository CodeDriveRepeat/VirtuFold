[Setup]
AppName=Veyra
AppVersion=0.3.0-alpha.1
DefaultDirName={localappdata}\Programs\Veyra
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
OutputDir=..\installers
OutputBaseFilename=Veyra-Windows-x64
Compression=lzma2/fast
[Files]
Source: "..\stage\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Tasks]
Name: "login"; Description: "Open Veyra when I sign in"; Flags: unchecked
[Icons]
Name: "{userprograms}\Veyra"; Filename: "{app}\node.exe"; Parameters: """{app}\scripts\serve.mjs"""; Flags: runminimized
Name: "{userstartup}\Veyra"; Filename: "{app}\node.exe"; Parameters: """{app}\scripts\serve.mjs"""; Tasks: login; Flags: runminimized
