/* Disposable guest EFI acceptance probe, never a host executable.
 * SPDX-License-Identifier: Apache-2.0 */
#include <Uefi.h>
#include <Protocol/Tcg2Protocol.h>
#include <intrin.h>

static VOID Emit(CONST CHAR8 *Text)
{
    while (*Text) { __outbyte(0x402, (UINT8)*Text++); }
}
static VOID Flag(CONST CHAR8 *Name, BOOLEAN Value)
{
    Emit(Name); Emit(Value ? "1\n" : "0\n");
}
EFI_STATUS EFIAPI EfiMain(EFI_HANDLE Image, EFI_SYSTEM_TABLE *System)
{
    EFI_GUID Global = {0x8be4df61,0x93ca,0x11d2,{0xaa,0x0d,0x00,0xe0,0x98,0x03,0x2b,0x8c}};
    EFI_GUID TcgGuid = EFI_TCG2_PROTOCOL_GUID;
    EFI_GUID Vendor = {0x2813a189,0xa0dc,0x45f2,{0xa1,0x26,0xb3,0xf8,0x0d,0x12,0x4f,0x22}};
    EFI_TCG2_PROTOCOL *Tcg;
    EFI_TCG2_BOOT_SERVICE_CAPABILITY Cap;
    EFI_STATUS Status;
    UINT8 Value, Counter = 0;
    UINTN Size;
    (VOID)Image;
    Emit("VF_PROBE_BEGIN\n");
    Size = 1; Value = 0;
    Status = System->RuntimeServices->GetVariable(L"SecureBoot", &Global, NULL, &Size, &Value);
    Flag("SECUREBOOT=", !EFI_ERROR(Status) && Value == 1);
    Size = 1; Value = 1;
    Status = System->RuntimeServices->GetVariable(L"SetupMode", &Global, NULL, &Size, &Value);
    Flag("SETUPMODE=", EFI_ERROR(Status) || Value != 0);
    Status = System->BootServices->LocateProtocol(&TcgGuid, NULL, (VOID **)&Tcg);
    if (!EFI_ERROR(Status)) {
        Cap.Size = sizeof(Cap);
        Status = Tcg->GetCapability(Tcg, &Cap);
        Flag("TPM2_PRESENT=", !EFI_ERROR(Status) && Cap.TPMPresentFlag);
    } else { Flag("TPM2_PRESENT=", FALSE); }
    Size = 1;
    Status = System->RuntimeServices->GetVariable(L"VirtuFoldProbe", &Vendor, NULL, &Size, &Counter);
    if (EFI_ERROR(Status)) { Counter = 0; }
    Flag("PERSISTED_VALUE_FOUND=", Counter > 0);
    Counter++;
    Status = System->RuntimeServices->SetVariable(L"VirtuFoldProbe", &Vendor,
        EFI_VARIABLE_NON_VOLATILE | EFI_VARIABLE_BOOTSERVICE_ACCESS | EFI_VARIABLE_RUNTIME_ACCESS,
        sizeof(Counter), &Counter);
    Flag("PERSISTED_VALUE_WRITTEN=", !EFI_ERROR(Status));
    Emit("VF_PROBE_END\n");
#ifdef VF_RUNTIME_RESET_TEST
    if (Counter == 1) {
        EFI_MEMORY_DESCRIPTOR *Map = NULL;
        UINTN MapSize = 0, MapKey, DescriptorSize, Offset;
        UINT32 DescriptorVersion;
        Status = System->BootServices->GetMemoryMap(&MapSize, Map, &MapKey,
            &DescriptorSize, &DescriptorVersion);
        if (Status != EFI_BUFFER_TOO_SMALL) { return EFI_ABORTED; }
        MapSize += 16 * DescriptorSize;
        Status = System->BootServices->AllocatePool(EfiLoaderData, MapSize, (VOID **)&Map);
        if (EFI_ERROR(Status)) { return Status; }
        Status = System->BootServices->GetMemoryMap(&MapSize, Map, &MapKey,
            &DescriptorSize, &DescriptorVersion);
        if (EFI_ERROR(Status)) { return Status; }
        Status = System->BootServices->ExitBootServices(Image, MapKey);
        if (EFI_ERROR(Status)) { return Status; }
        Emit("VF_EXIT_BOOT_SERVICES_OK\n");
        for (Offset = 0; Offset < MapSize; Offset += DescriptorSize) {
            EFI_MEMORY_DESCRIPTOR *Entry = (EFI_MEMORY_DESCRIPTOR *)((UINT8 *)Map + Offset);
            if (Entry->Attribute & EFI_MEMORY_RUNTIME) { Entry->VirtualStart = Entry->PhysicalStart; }
        }
        Status = System->RuntimeServices->SetVirtualAddressMap(MapSize,
            DescriptorSize, DescriptorVersion, Map);
        Flag("VIRTUAL_MAP_OK=", !EFI_ERROR(Status));
        if (EFI_ERROR(Status)) { for (;;) { __halt(); } }
        Size = 1; Value = 0;
        Status = System->RuntimeServices->GetVariable(L"SecureBoot", &Global, NULL, &Size, &Value);
        Flag("RUNTIME_SECUREBOOT=", !EFI_ERROR(Status) && Value == 1);
        Emit("VF_GUEST_RESET_REQUEST\n");
        System->RuntimeServices->ResetSystem(EfiResetCold, EFI_SUCCESS, 0, NULL);
        Emit("VF_RESET_UNEXPECTEDLY_RETURNED\n");
        for (;;) { __halt(); }
    }
    Emit("VF_RUNTIME_RESET_RESUMED\n");
#endif
    System->ConOut->OutputString(System->ConOut, L"VirtuFold firmware acceptance probe completed.\r\n");
    for (;;) { System->BootServices->Stall(1000000); }
}
