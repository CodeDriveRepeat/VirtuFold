import {mkdtemp,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from '../../../../apps/desktop/node_modules/playwright-core/index.mjs';
import {spawn} from 'node:child_process';
const audit=await mkdtemp(join(tmpdir(),'virtufold-orca-'));const prefs=join(audit,'prefs');await mkdir(prefs);
const browser=await chromium.launch({headless:false,executablePath:process.env.VIRTUFOLD_AUDIT_CHROMIUM || chromium.executablePath(),args:['--force-renderer-accessibility'],env:{...process.env,NO_AT_BRIDGE:'0'}});
console.log("Native browser version",browser.version());const page=await browser.newPage();await page.goto('http://127.0.0.1:1447');await page.getByRole('navigation').getByRole('button',{name:'Settings',exact:true}).click();
const orca=spawn('/usr/bin/orca',['--user-prefs',prefs,'--debug-file',join(audit,'orca.log')],{stdio:['ignore','pipe','pipe']});
console.log('Raw isolated Orca log:',join(audit,'orca.log'));
orca.stdout.on('data',c=>process.stdout.write(c));orca.stderr.on('data',c=>process.stdout.write(c));
try {await page.waitForTimeout(5000);await page.bringToFront();await page.getByRole('button',{name:'Choose theme',exact:true}).focus();await page.waitForTimeout(1500);await page.keyboard.press('Enter');await page.keyboard.press('Tab');await page.waitForTimeout(1500);await page.keyboard.press('Enter');await page.waitForTimeout(1500);}finally{orca.kill('SIGKILL');await browser.close();}
