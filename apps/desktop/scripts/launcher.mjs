import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
if(Number(process.versions.node.split('.')[0])<22)throw Error('VirtuFold requires Node 22 or newer. Use nvm use before installing its launcher.');
const home = homedir(), script = fileURLToPath(new URL('serve.mjs', import.meta.url));
const quote = s => '"' + s.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('`', '\\`').replaceAll('$', '\\$') + '"';
const autostart = process.argv.includes('--autostart');
const disable = process.argv.includes('--disable-autostart');
async function save(file, text, mode = 0o644) { await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, text, { mode }); console.log(file); }
if (process.platform === 'linux') {
 const entry = `[Desktop Entry]\nType=Application\nName=VirtuFold\nComment=Local virtualization manager\nExec=${quote(process.execPath)} ${quote(script)}\nIcon=${fileURLToPath(new URL('../dist/virtufold.svg', import.meta.url))}\nTerminal=false\nCategories=System;\n`;
 await save(path.join(home, '.local/share/applications/virtufold.desktop'), entry);
 const startup = path.join(home, '.config/autostart/virtufold.desktop');
 if (autostart) await save(startup, entry);
 if (disable) await unlink(startup).catch(e => { if (e.code !== 'ENOENT') throw e; });
} else if (process.platform === 'win32') {
 const cmd = `@echo off\r\n"${process.execPath}" "${script}"\r\n`;
 await save(path.join(home, 'Desktop/VirtuFold.cmd'), cmd);
 const startup = path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Startup/VirtuFold.cmd');
 if (autostart) await save(startup, cmd);
 if (disable) await unlink(startup).catch(e => { if (e.code !== 'ENOENT') throw e; });
} else if (process.platform === 'darwin') {
 await save(path.join(home, 'Desktop/VirtuFold.command'), `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(script)}\n`, 0o755);
 const xml = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const startup = path.join(home, 'Library/LaunchAgents/local.virtufold.plist');
 if (autostart) await save(startup, `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>Label</key><string>local.virtufold</string><key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(script)}</string></array><key>RunAtLoad</key><true/></dict></plist>`);
 if (disable) await unlink(startup).catch(e => { if (e.code !== 'ENOENT') throw e; });
} else throw new Error('Unsupported operating system');
