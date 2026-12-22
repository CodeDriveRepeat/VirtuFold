# Virtual TPM and firmware

VirtuFold can give each supported VM its own persistent virtual TPM, separate from your computer’s physical TPM.

Keep a VM’s disks, firmware variables and TPM state together when backing it up. Do not delete or recreate TPM state to fix a boot problem: it can make protected guest data inaccessible. Removing a VM deletes its owned TPM and firmware state.

Windows 11 requires the supported Windows x64 runtime, Secure Boot and TPM 2.0 settings. Other guest profiles and hosts expose only available options.

[User guides](../docs/user/README.md) · [Platform support](../docs/features.md)
