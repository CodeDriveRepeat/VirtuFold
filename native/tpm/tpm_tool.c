/* Copyright VirtuFold contributors. SPDX-License-Identifier: Apache-2.0 */
#include "virtufold_tpm.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(int argc, char **argv)
{
    unsigned char request[4096], response[4096];
    uint32_t size, capacity;
    int result, i;
    if (argc == 2 && !strcmp(argv[1], "--version")) {
        printf("VirtuFold native TPM 2.0 ABI %u\n", VirtuFoldTpmAbiVersion());
        return 0;
    }
    if (argc == 2 && !strcmp(argv[1], "--create")) {
        result = VirtuFoldTpmInitialize(1);
        VirtuFoldTpmShutdown();
        if (result) { fprintf(stderr, "TPM state provisioning failed: %d\n", result); return 1; }
        puts("Created independent TPM 2.0 state");
        return 0;
    }
    if (argc != 3 || strcmp(argv[1], "--command")) {
        fputs("Usage: --version | --create | --command <TPM command hex>\n", stderr);
        return 2;
    }
    size = (uint32_t)strlen(argv[2]);
    if (size < 20 || size % 2 || size / 2 > VirtuFoldTpmBufferSize()) { return 2; }
    size /= 2;
    for (i = 0; i < (int)size; i++) {
        char pair[3] = {argv[2][i * 2], argv[2][i * 2 + 1], 0}, *end;
        unsigned long value = strtoul(pair, &end, 16);
        if (*end) { return 2; }
        request[i] = (unsigned char)value;
    }
    result = VirtuFoldTpmInitialize(0);
    if (result) { fprintf(stderr, "Existing TPM state unavailable: %d\n", result); return 1; }
    /* Firmware normally sends TPM2_Startup before ordinary commands. */
    { unsigned char startup[] = {0x80,1,0,0,0,12,0,0,1,0x44,0,0};
      capacity = VirtuFoldTpmBufferSize();
      result = VirtuFoldTpmExecute(0, startup, sizeof(startup), response, &capacity); }
    capacity = VirtuFoldTpmBufferSize();
    if (!result) { result = VirtuFoldTpmExecute(0, request, size, response, &capacity); }
    if (!result) { for (i = 0; i < (int)capacity; i++) { printf("%02x", response[i]); } puts(""); }
    VirtuFoldTpmShutdown();
    return result ? 1 : 0;
}
