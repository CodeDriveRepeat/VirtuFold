// Adapter for the standard-user wrapper: keep PowerShell arguments out of a
// shell command string and write the report only in its owned evidence folder.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
const [script,report,...args]=process.argv.slice(2);
assert.equal(process.platform,'win32');
assert.ok(path.isAbsolute(script)&&path.isAbsolute(report));
assert.ok(args.length===0||args.length===1&&args[0]==='-VerifyRuntime');
const executable=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
try{
 const result=await promisify(execFile)(executable,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,'-ReportPath',report,...args],{windowsHide:true,timeout:1200000,maxBuffer:4*1024*1024});
 process.stdout.write(result.stdout);process.stderr.write(result.stderr);
}catch(error){process.stderr.write(error.stderr||error.message);process.exitCode=1;}
