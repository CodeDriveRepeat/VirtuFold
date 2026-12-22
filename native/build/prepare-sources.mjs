// Reproducible integration overlays; do not modify TPM algorithms.
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const repository=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
const build=path.join(repository,'.native-build');
async function replace(file,before,after){
 const text=(await readFile(file,'utf8')).replaceAll('\r\n','\n');
 if(text.includes(after))return;
 if(!text.includes(before))throw Error('Upstream integration point changed: '+file);
 await writeFile(file,text.replace(before,after));
}
const qemu=path.resolve(process.argv[2]||path.join(build,'qemu-11.2')),tpm=path.join(build,'ms-tpm-20-ref','TPMCmd');
// qemu-bundle is a developer convenience, not the installation/staging tree.
// Creating its links requires Windows Developer Mode; normal Windows builds
// instead stage runtime files explicitly, without changing host policy.
await replace(path.join(qemu,'meson.build'),
 "meson.add_postconf_script(find_program('scripts/symlink-install-tree.py'))",
 "if host_machine.system() != 'windows'\n  meson.add_postconf_script(find_program('scripts/symlink-install-tree.py'))\nendif");
await replace(path.join(tpm,'CMakeLists.txt'),
 'set(OSSL_INCLUDE_SUBDIR ${CMAKE_SOURCE_DIR}/OsslInclude${OSSL_INCLUDE_SUBDIR})',
 'set(OSSL_INCLUDE_SUBDIR "${OPENSSL_ROOT_DIR}/include")');
// The reference adapter uses the OpenSSL BIGNUM layout. Its five fields were
// checked against the pinned OpenSSL 3.5.10 crypto/bn/bn_local.h. Keep the
// upstream mandatory LIBRARY_COMPATIBILITY_CHECK and reject other newer ABIs.
await replace(path.join(tpm,'tpm','cryptolibs','Ossl','include','Ossl','BnToOsslMath.h'),
 '#if OPENSSL_VERSION_NUMBER >= 0x30100000L',
 '#if OPENSSL_VERSION_NUMBER >= 0x30100000L && !(OPENSSL_VERSION_MAJOR == 3 && OPENSSL_VERSION_MINOR == 5 && OPENSSL_VERSION_PATCH == 10)');
await replace(path.join(qemu,'meson.build'),
 "have_tpm = get_option('tpm') \\\n  .require(host_os != 'windows', error_message: 'TPM emulation only available on POSIX systems') \\\n  .allowed()",
 "have_tpm = get_option('tpm').allowed()");
// CRB command RAM occupies a sub-page region next to its MMIO registers.
// Leave that whole page unmapped so WHPX exits to QEMU's memory emulation;
// passing the unaligned fragment to WHvUnmapGpaRange aborts VM creation.
await replace(path.join(qemu,'accel','whpx','whpx-common.c'),
 '    if (!add) {\n        hr = whp_dispatch.WHvUnmapGpaRange(whpx->partition,',
 '    if (!add) {\n        uint64_t page_offset = gva % page_size;\n        gva -= page_offset;\n        size = ROUND_UP(size + page_offset, page_size);\n        if (!size) {\n            return;\n        }\n        hr = whp_dispatch.WHvUnmapGpaRange(whpx->partition,');
await replace(path.join(qemu,'Kconfig.host'),
 'config LINUX\n    bool',
 'config LINUX\n    bool\n\nconfig WIN32\n    bool');
await replace(path.join(qemu,'meson.build'),
 "  (host_os == 'linux' ? ['CONFIG_LINUX=y'] : [])",
 "  (host_os == 'linux' ? ['CONFIG_LINUX=y'] : []) + \\\n  (host_os == 'windows' ? ['CONFIG_WIN32=y'] : [])");
await replace(path.join(qemu,'backends','tpm','Kconfig'),
 'config TPM_EMULATOR\n    bool\n    default y\n    depends on TPM_BACKEND',
 'config TPM_EMULATOR\n    bool\n    default y\n    depends on TPM_BACKEND && !WIN32\n\nconfig TPM_VIRTUFOLD\n    bool\n    default y\n    depends on TPM_BACKEND && WIN32');
await replace(path.join(qemu,'backends','tpm','meson.build'),
 "  system_ss.add(when: 'CONFIG_TPM_EMULATOR', if_true: files('tpm_emulator.c'))",
 "  system_ss.add(when: 'CONFIG_TPM_EMULATOR', if_true: files('tpm_emulator.c'))\n  system_ss.add(when: 'CONFIG_TPM_VIRTUFOLD', if_true: files('tpm_virtufold.c'))");
await replace(path.join(qemu,'qapi','tpm.json'),
 "'data': [ 'passthrough', 'emulator' ]",
 "'data': [ 'passthrough', 'emulator', 'virtufold' ]");
await replace(path.join(qemu,'qapi','tpm.json'),
 '# @emulator: Software Emulator TPM type (since 2.11)',
 '# @emulator: Software Emulator TPM type (since 2.11)\n#\n# @virtufold: Native Windows in-process TPM type (since 11.1)');
await replace(path.join(qemu,'qapi','tpm.json'),
 "{ 'struct': 'TPMEmulatorOptions', 'data': { 'chardev' : 'str' },\n  'if': 'CONFIG_TPM' }",
 "{ 'struct': 'TPMEmulatorOptions', 'data': { 'chardev' : 'str' },\n  'if': 'CONFIG_TPM' }\n\n##\n# @TPMVirtuFoldOptions:\n#\n# @library: Absolute native Windows TPM library path.\n#\n# Since: 11.1\n##\n{ 'struct': 'TPMVirtuFoldOptions', 'data': { 'library': 'str' }, 'if': 'CONFIG_TPM' }\n\n##\n# @TPMVirtuFoldOptionsWrapper:\n#\n# @data: Native TPM library configuration.\n#\n# Since: 11.1\n##\n{ 'struct': 'TPMVirtuFoldOptionsWrapper', 'data': { 'data': 'TPMVirtuFoldOptions' }, 'if': 'CONFIG_TPM' }");
await replace(path.join(qemu,'qapi','tpm.json'),
 "'emulator': 'TPMEmulatorOptionsWrapper' },",
 "'emulator': 'TPMEmulatorOptionsWrapper',\n            'virtufold': 'TPMVirtuFoldOptionsWrapper' },");
let backend=await readFile(path.join(repository,'native','qemu','tpm_virtufold.c'),'utf8');
const util=await readFile(path.join(qemu,'include','system','tpm_util.h'),'utf8');
if(util.includes('void tpm_util_write_fatal_error_response(uint8_t *out, uint32_t out_len);')){
 backend=backend.replace('tpm_util_write_fatal_error_response(cmd->out, cmd->out_len, TPM_VERSION_2_0);','tpm_util_write_fatal_error_response(cmd->out, cmd->out_len);');
}else if(!/tpm_util_write_fatal_error_response\(uint8_t \*out, uint32_t out_len,\s+TPMVersion tpm_version\);/.test(util))throw Error('Unknown QEMU TPM response helper API');
await writeFile(path.join(qemu,'backends','tpm','tpm_virtufold.c'),backend);
console.log('Prepared pinned QEMU and TPM integration sources');
