import {homedir} from 'node:os';
import path from 'node:path';
export function hostDefaults(platform=process.platform,home=homedir()) {
 return {platform,isoExample:(platform==='win32'?path.win32:path.posix).join(home,'Downloads','installer.iso')};
}
