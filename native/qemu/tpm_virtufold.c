/*
 * Native Windows in-process TPM 2.0 backend.
 * Copyright VirtuFold contributors.
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * The DLL owns one Microsoft reference TPM instance and its VM's NVChip file.
 * No host hardware TPM, external listening socket, or shared TPM state is used.
 */
#include "qemu/osdep.h"
#include "qemu/module.h"
#include "qemu/error-report.h"
#include "system/tpm_backend.h"
#include "system/tpm_util.h"
#include "qapi/qapi-types-tpm.h"
#include "migration/blocker.h"
#include "tpm_int.h"

#define TYPE_TPM_VIRTUFOLD "tpm-virtufold"
OBJECT_DECLARE_SIMPLE_TYPE(TPMVirtuFold, TPM_VIRTUFOLD)

typedef uint32_t (*VFTpmVersion)(void);
typedef int (*VFTpmInit)(uint32_t);
typedef int (*VFTpmExecute)(uint8_t, const uint8_t *, uint32_t, uint8_t *, uint32_t *);
typedef int (*VFTpmReset)(void);
typedef void (*VFTpmVoid)(void);

struct TPMVirtuFold {
    TPMBackend parent_obj;
    HMODULE module;
    char *library;
    bool started;
    uint32_t buffer_size;
    VFTpmInit initialize;
    VFTpmExecute execute;
    VFTpmReset reset;
    VFTpmVoid cancel;
    VFTpmVoid shutdown;
    Error *migration_blocker;
};

static const QemuOptDesc virtufold_opts[] = {
    TPM_STANDARD_CMDLINE_OPTS,
    { .name = "library", .type = QEMU_OPT_STRING,
      .help = "Absolute path to the matching native VirtuFold TPM DLL" },
    { }
};

static int virtufold_startup(TPMBackend *tb, size_t requested_size)
{
    TPMVirtuFold *s = TPM_VIRTUFOLD(tb);
    int result;
    if (requested_size && requested_size > s->buffer_size) {
        error_report("virtufold-tpm: requested TPM buffer exceeds the library limit");
        return -1;
    }
    result = s->started ? s->reset() : s->initialize(0);
    if (result) {
        error_report("virtufold-tpm: cannot open this VM's existing TPM state (%d); "
                     "restore its NVChip from backup, do not regenerate it", result);
        return -1;
    }
    s->started = true;
    return 0;
}

static void virtufold_reset(TPMBackend *tb)
{
    TPMVirtuFold *s = TPM_VIRTUFOLD(tb);
    if (s->started && s->reset()) {
        error_report("virtufold-tpm: TPM reset failed");
    }
}

static void virtufold_cancel(TPMBackend *tb)
{
    TPMVirtuFold *s = TPM_VIRTUFOLD(tb);
    if (s->started) { s->cancel(); }
}

static TPMVersion virtufold_version(TPMBackend *tb) { return TPM_VERSION_2_0; }
static size_t virtufold_buffer_size(TPMBackend *tb)
{
    return TPM_VIRTUFOLD(tb)->buffer_size;
}

static TpmTypeOptions *virtufold_options(TPMBackend *tb)
{
    TPMVirtuFold *s = TPM_VIRTUFOLD(tb);
    TpmTypeOptions *options = g_new0(TpmTypeOptions, 1);
    options->type = TPM_TYPE_VIRTUFOLD;
    options->u.virtufold.data = g_new0(TPMVirtuFoldOptions, 1);
    options->u.virtufold.data->library = g_strdup(s->library);
    return options;
}

static void virtufold_request(TPMBackend *tb, TPMBackendCmd *cmd, Error **errp)
{
    TPMVirtuFold *s = TPM_VIRTUFOLD(tb);
    uint32_t capacity = MIN(cmd->out_len, s->buffer_size);
    int result;
    if (!s->started || cmd->in_len < 10 || cmd->in_len > s->buffer_size) {
        result = -1;
    } else {
        result = s->execute(cmd->locty, cmd->in, cmd->in_len, cmd->out, &capacity);
    }
    if (result) {
        tpm_util_write_fatal_error_response(cmd->out, cmd->out_len, TPM_VERSION_2_0);
        error_setg(errp, "virtufold-tpm: command transport failed (%d)", result);
        return;
    }
    /* The normal TPM response header contains its actual response length. */
    cmd->selftest_done = false;
}

static TPMBackend *virtufold_create(QemuOpts *opts)
{
    TPMVirtuFold *s = TPM_VIRTUFOLD(object_new(TYPE_TPM_VIRTUFOLD));
    const char *library = qemu_opt_get(opts, "library");
    g_autofree gunichar2 *wide = NULL;
    VFTpmVersion abi, buffer_size;
    Error *err = NULL;
    if (!library || !g_path_is_absolute(library)) {
        error_report("virtufold-tpm: library must name the absolute native TPM DLL path");
        goto failed;
    }
    s->library = g_strdup(library);
    wide = g_utf8_to_utf16(library, -1, NULL, NULL, NULL);
    if (!wide) { goto failed; }
    s->module = LoadLibraryExW((LPCWSTR)wide, NULL,
                  LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_DEFAULT_DIRS);
    if (!s->module) {
        error_report("virtufold-tpm: cannot load the native TPM DLL (Windows error %lu)",
                     GetLastError());
        goto failed;
    }
    abi = (VFTpmVersion)GetProcAddress(s->module, "VirtuFoldTpmAbiVersion");
    buffer_size = (VFTpmVersion)GetProcAddress(s->module, "VirtuFoldTpmBufferSize");
    s->initialize = (VFTpmInit)GetProcAddress(s->module, "VirtuFoldTpmInitialize");
    s->execute = (VFTpmExecute)GetProcAddress(s->module, "VirtuFoldTpmExecute");
    s->reset = (VFTpmReset)GetProcAddress(s->module, "VirtuFoldTpmReset");
    s->cancel = (VFTpmVoid)GetProcAddress(s->module, "VirtuFoldTpmCancel");
    s->shutdown = (VFTpmVoid)GetProcAddress(s->module, "VirtuFoldTpmShutdown");
    if (!abi || !buffer_size || !s->initialize || !s->execute || !s->reset ||
        !s->cancel || !s->shutdown || abi() != 1) {
        error_report("virtufold-tpm: incompatible native TPM library ABI");
        goto failed;
    }
    s->buffer_size = buffer_size();
    if (s->buffer_size < 1024 || s->buffer_size > 65536) {
        error_report("virtufold-tpm: invalid native TPM buffer size");
        goto failed;
    }
    error_setg(&s->migration_blocker,
               "This native TPM backend requires coordinated persistent-state "
               "backup; live migration and VM snapshots are not supported");
    if (migrate_add_blocker(&s->migration_blocker, &err) < 0) {
        error_report_err(err);
        goto failed;
    }
    return TPM_BACKEND(s);
failed:
    object_unref(OBJECT(s));
    return NULL;
}

static void virtufold_finalize(Object *obj)
{
    TPMVirtuFold *s = TPM_VIRTUFOLD(obj);
    if (s->started && s->shutdown) { s->shutdown(); }
    if (s->module) { FreeLibrary(s->module); }
    migrate_del_blocker(&s->migration_blocker);
    g_free(s->library);
}

static void virtufold_class_init(ObjectClass *klass, const void *data)
{
    TPMBackendClass *backend = TPM_BACKEND_CLASS(klass);
    backend->type = TPM_TYPE_VIRTUFOLD;
    backend->opts = virtufold_opts;
    backend->desc = "VirtuFold native Windows in-process TPM 2.0";
    backend->create = virtufold_create;
    backend->startup_tpm = virtufold_startup;
    backend->reset = virtufold_reset;
    backend->cancel_cmd = virtufold_cancel;
    backend->get_tpm_version = virtufold_version;
    backend->get_buffer_size = virtufold_buffer_size;
    backend->get_tpm_options = virtufold_options;
    backend->handle_request = virtufold_request;
}

static const TypeInfo virtufold_info = {
    .name = TYPE_TPM_VIRTUFOLD,
    .parent = TYPE_TPM_BACKEND,
    .instance_size = sizeof(TPMVirtuFold),
    .class_init = virtufold_class_init,
    .instance_finalize = virtufold_finalize,
};
static void virtufold_register(void) { type_register_static(&virtufold_info); }
type_init(virtufold_register)
