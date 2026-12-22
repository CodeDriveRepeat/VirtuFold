/* Copyright VirtuFold contributors. SPDX-License-Identifier: Apache-2.0
 * Integration only: TPM algorithms and command processing are provided unchanged
 * by Microsoft's BSD-licensed TPM reference implementation and OpenSSL.
 * One library instance per QEMU process; NVChip belongs to that process's VM cwd.
 */
#define VIRTUFOLD_TPM_BUILD
#include "virtufold_tpm.h"
#include "simulatorPrivate.h"
#include <windows.h>
#include <string.h>

static SRWLOCK command_lock = SRWLOCK_INIT;
static HANDLE state_lock = INVALID_HANDLE_VALUE;
static int initialized;

uint32_t VirtuFoldTpmAbiVersion(void) { return 1; }
uint32_t VirtuFoldTpmBufferSize(void) { return MAX_COMMAND_SIZE > MAX_RESPONSE_SIZE ? MAX_COMMAND_SIZE : MAX_RESPONSE_SIZE; }

int VirtuFoldTpmInitialize(uint32_t create_new)
{
    WIN32_FILE_ATTRIBUTE_DATA attributes;
    HANDLE reserved;
    int result = -1;
    AcquireSRWLockExclusive(&command_lock);
    if (initialized) { result = -2; goto out; }
    state_lock = CreateFileW(L"NVChip.lock", GENERIC_READ | GENERIC_WRITE, 0,
                            NULL, OPEN_ALWAYS, FILE_FLAG_DELETE_ON_CLOSE, NULL);
    if (state_lock == INVALID_HANDLE_VALUE) { result = -3; goto out; }
    if (create_new) {
        reserved = CreateFileW(L"NVChip", GENERIC_READ | GENERIC_WRITE,
                               FILE_SHARE_READ | FILE_SHARE_WRITE, NULL,
                               CREATE_NEW, FILE_ATTRIBUTE_NORMAL, NULL);
        if (reserved == INVALID_HANDLE_VALUE) { result = -4; goto failed; }
        CloseHandle(reserved);
    } else {
        /* The reference platform can recreate malformed files. Prevent that
         * before opening existing state: losing TPM keys must be a hard error. */
        if (!GetFileAttributesExW(L"NVChip", GetFileExInfoStandard, &attributes) ||
            (attributes.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) ||
            attributes.nFileSizeHigh || attributes.nFileSizeLow != NV_MEMORY_SIZE) {
            result = -5; goto failed;
        }
    }
    if (_plat__NVEnable(NULL, 0) != 0) { result = -6; goto failed_nv; }
    if (_plat__NVNeedsManufacture()) {
        if (!create_new) { result = -7; goto failed_nv; }
        if (TPM_Manufacture(MANUF_FIRST_TIME) != MANUF_OK) { result = -8; goto failed_nv; }
    }
    _plat__NVDisable((void *)FALSE, 0);
    _rpc__Signal_PowerOn(false);
    _rpc__Signal_NvOn();
    initialized = 1;
    result = 0;
    goto out;
failed_nv:
    _plat__NVDisable((void *)FALSE, 0);
failed:
    CloseHandle(state_lock);
    state_lock = INVALID_HANDLE_VALUE;
out:
    ReleaseSRWLockExclusive(&command_lock);
    return result;
}

int VirtuFoldTpmExecute(uint8_t locality, const uint8_t *input,
                       uint32_t input_size, uint8_t *output, uint32_t *output_size)
{
    unsigned char request_copy[MAX_COMMAND_SIZE];
    _IN_BUFFER request;
    _OUT_BUFFER response;
    uint32_t capacity;
    int result = -1;
    if (!input || !output || !output_size || input_size < 10 ||
        input_size > MAX_COMMAND_SIZE || locality > 4) { return -9; }
    capacity = *output_size;
    if (capacity < 10 || capacity > MAX_RESPONSE_SIZE) { return -10; }
    AcquireSRWLockExclusive(&command_lock);
    if (!initialized) { goto out; }
    memcpy(request_copy, input, input_size);
    request.Buffer = request_copy;
    request.BufferSize = input_size;
    response.Buffer = output;
    response.BufferSize = capacity;
    _rpc__Signal_CancelOff();
    _rpc__Send_Command(locality, request, &response);
    if (response.BufferSize < 10 || response.BufferSize > capacity) { result = -11; goto out; }
    if (response.Buffer != output) { memcpy(output, response.Buffer, response.BufferSize); }
    *output_size = response.BufferSize;
    result = 0;
out:
    SecureZeroMemory(request_copy, sizeof(request_copy));
    ReleaseSRWLockExclusive(&command_lock);
    return result;
}

int VirtuFoldTpmReset(void)
{
    AcquireSRWLockExclusive(&command_lock);
    if (!initialized) { ReleaseSRWLockExclusive(&command_lock); return -1; }
    _rpc__Signal_PowerOff();
    _rpc__Signal_PowerOn(false);
    _rpc__Signal_NvOn();
    ReleaseSRWLockExclusive(&command_lock);
    return 0;
}

void VirtuFoldTpmCancel(void) { _rpc__Signal_CancelOn(); }
void VirtuFoldTpmShutdown(void)
{
    AcquireSRWLockExclusive(&command_lock);
    if (initialized) {
        _rpc__Signal_PowerOff();
        initialized = 0;
    }
    if (state_lock != INVALID_HANDLE_VALUE) {
        CloseHandle(state_lock);
        state_lock = INVALID_HANDLE_VALUE;
    }
    ReleaseSRWLockExclusive(&command_lock);
}
