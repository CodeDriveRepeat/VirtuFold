/* Copyright VirtuFold contributors. SPDX-License-Identifier: Apache-2.0 */
#ifndef VIRTUFOLD_TPM_H
#define VIRTUFOLD_TPM_H
#include <stdint.h>
#ifdef VIRTUFOLD_TPM_BUILD
#define VF_TPM_API __declspec(dllexport)
#else
#define VF_TPM_API __declspec(dllimport)
#endif
VF_TPM_API uint32_t VirtuFoldTpmAbiVersion(void);
VF_TPM_API uint32_t VirtuFoldTpmBufferSize(void);
/* create_new is permitted only by the provisioning tool in a new VM directory. */
VF_TPM_API int VirtuFoldTpmInitialize(uint32_t create_new);
VF_TPM_API int VirtuFoldTpmExecute(uint8_t locality, const uint8_t *input,
                                 uint32_t input_size, uint8_t *output,
                                 uint32_t *output_size);
VF_TPM_API int VirtuFoldTpmReset(void);
VF_TPM_API void VirtuFoldTpmCancel(void);
VF_TPM_API void VirtuFoldTpmShutdown(void);
#endif
