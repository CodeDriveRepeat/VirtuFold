param([ValidateSet('syntax','build')][string]$Phase='build')
$ErrorActionPreference='Stop'
Set-Location ([IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../apps/desktop')))
$compiler=[IO.Path]::GetFullPath('../../.native-build/inno-7.1.1')
if($Phase -eq 'syntax'){
 foreach($file in @('scripts/windows-installer-guard.ps1','scripts/windows-installer-controller.ps1','scripts/windows-package-rollback.ps1','../../native/tests/windows-standard-user.ps1','../../native/tests/windows-standard-user-entry.ps1')){
  $tokens=$null;$errors=$null;[Management.Automation.Language.Parser]::ParseFile((Resolve-Path $file),[ref]$tokens,[ref]$errors)|Out-Null;if($errors.Count){throw ($errors|Out-String)}
 }
 $download=Join-Path $env:RUNNER_TEMP 'inno-download';New-Item -ItemType Directory -Force $download|Out-Null;$setup=Join-Path $download 'inno-setup.exe'
 Invoke-WebRequest https://github.com/jrsoftware/issrc/releases/download/is-7_1_1/innosetup-7.1.1-x64.exe -OutFile $setup
 if((Get-FileHash $setup -Algorithm SHA256).Hash.ToLowerInvariant() -ne '8a5a6711c3766a6e5fb74f280ba0e3551e719ce94538d901fdbd1f8f9920b3f0'){throw 'Compiler digest mismatch'}
 $signature=Get-AuthenticodeSignature $setup;if($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Pyrsys B.V.'){throw 'Compiler signature mismatch'}
 $process=Start-Process $setup -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/CURRENTUSER',('/DIR="'+$compiler+'"')) -Wait -PassThru;if($process.ExitCode -ne 0){throw 'Compiler setup failed'}
 $syntax=[IO.Path]::GetFullPath('../../.native-build/installer-syntax');New-Item -ItemType Directory -Force "$syntax/payload","$syntax/output"|Out-Null
 Copy-Item (Get-Command node).Source "$syntax/payload/node.exe";Copy-Item scripts "$syntax/payload/scripts" -Recurse
 # A manifest-complete stub payload exercises actual setup/uninstall mechanics
 # before the real Go/runtime build. It never launches a guest or manager.
 $fixtureScript=@'
import {access,mkdir,writeFile} from "node:fs/promises";
import path from "node:path";
import {requiredFiles,createUpdateManifest} from "./scripts/update-manifest.mjs";
const root=process.argv[1];
for(const name of requiredFiles("win32")){const file=path.join(root,name);try{await access(file);}catch{await mkdir(path.dirname(file),{recursive:true});await writeFile(file,"Installer fixture only; this is not a runnable application.\n");}}
console.log(JSON.stringify(await createUpdateManifest(root,"0.0.0-rc.1")));
'@
 $fixtureIdentity=(& node --input-type=module -e $fixtureScript "$syntax/payload")|ConvertFrom-Json
 if($LASTEXITCODE -ne 0 -or !$fixtureIdentity.sha256){throw 'Installer fixture manifest failed'}
 $fixtureBytes=(@(Get-ChildItem "$syntax/payload" -File -Recurse)|Measure-Object Length -Sum).Sum
 & "$compiler/ISCC.exe" --quiet "/DStageDir=$syntax/payload" "/DOutputDir=$syntax/output" '/DAppVersion=0.0.0-rc.1' '/DNumericVersion=0.0.0.0' ('/DUpdateManifestSha256='+$fixtureIdentity.sha256) ('/DPayloadBytes='+$fixtureBytes) packaging/windows.iss
 if($LASTEXITCODE -ne 0){throw 'Native installer source did not compile'}
 "WINDOWS_SYNTAX_INSTALLER=$syntax/output/VirtuFold-0.0.0-rc.1-Windows-x64.exe" >> $env:GITHUB_ENV
 exit 0
}
$baseline=Join-Path $env:RUNNER_TEMP 'virtufold-baseline';New-Item -ItemType Directory -Force $baseline|Out-Null
gh release download v0.3.5-beta.2 --repo CodeDriveRepeat/VirtuFold --pattern VirtuFold-0.3.5-beta.2-Windows-x64.exe --dir $baseline
if($LASTEXITCODE -ne 0){throw 'Baseline download failed'}
$setup=Join-Path $baseline 'VirtuFold-0.3.5-beta.2-Windows-x64.exe'
if((Get-FileHash $setup -Algorithm SHA256).Hash.ToLowerInvariant() -ne '3e98128fa164fb4d2ae05d2b707b9a36442db6b9b792bff2196bae5499903443'){throw 'Baseline digest mismatch'}
$installed=Join-Path $baseline 'runtime-source'
$process=Start-Process $setup -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/DIR="'+$installed+'"'),'/TASKS=""') -Wait -PassThru
if($process.ExitCode -ne 0){throw 'Baseline runtime staging failed'}
$node=[IO.Path]::GetFullPath('../../.native-build/node-v26.15.1-win-x64');New-Item -ItemType Directory -Force $node|Out-Null
Copy-Item "$installed/node.exe" $node;Copy-Item "$installed/Node-LICENSE" "$node/LICENSE"
./packaging/windows.ps1 -RuntimeDirectory "$installed/qemu"
$evidence=[IO.Path]::GetFullPath(('test-evidence/windows-native-'+[guid]::NewGuid()));New-Item -ItemType Directory -Force "$evidence/inputs"|Out-Null
$candidate=@(Get-ChildItem installers -Recurse -Filter 'VirtuFold-*-Windows-x64.exe');$archive=@(Get-ChildItem installers -Recurse -Filter '*-win32-x64-update.tar.gz')
if($candidate.Count -ne 1 -or $archive.Count -ne 1){throw 'Expected one exact new candidate and update archive'}
Copy-Item $candidate[0].FullName "$evidence/inputs/candidate.exe";Copy-Item $setup "$evidence/inputs/baseline.exe";Copy-Item $archive[0].FullName "$evidence/inputs/update.tar.gz"
$request=@{version=1;sourceRevision=$env:QUALIFICATION_SOURCE;evidence=$evidence;candidate="$evidence/inputs/candidate.exe";candidateSha256=(Get-FileHash $candidate[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant();baseline="$evidence/inputs/baseline.exe";baselineSha256='3e98128fa164fb4d2ae05d2b707b9a36442db6b9b792bff2196bae5499903443';updateArchive="$evidence/inputs/update.tar.gz";updateManifestSha256=(Get-Content ($archive[0].FullName+'.manifest-sha256') -Raw).Trim()}
[IO.File]::WriteAllText("$evidence/request.json",($request|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText("$evidence/arguments.json",(@("$evidence/request.json")|ConvertTo-Json -AsArray),[Text.UTF8Encoding]::new($false))
"WINDOWS_NATIVE_EVIDENCE=$evidence" >> $env:GITHUB_ENV
