# VirtuFold user guide

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

VirtuFold provides a cloud-style workflow for VMs: create or import, configure, run and connect, protect and recover, then automate. Networks, disks and OS images support those VMs. Broader managed cloud services belong in the separate [Hearthplane](https://github.com/CodeDriveRepeat/Hearthplane) project. See the [VM workflow](vm-workflow.md) and [product scope](../product-scope.md).

The button names below match the English app. Some options depend on your computer and installed runtime.

On Linux, choose **VirtuFold (QEMU)** for the hardware and network screens shown here. The regular **VirtuFold** launcher keeps your existing libvirt VMs.

The screenshots use example resources in the English interface. Older screenshots may label **VM overview** as **Lab Overview**. Host-specific controls may differ.

Version **0.3.8-beta.3** includes the local terminal, bundled OpenTofu and automatic Ubuntu LTS lab setup. **VM overview → Host capacity** shows deployment budgets; **Settings → Minimum host reserve** keeps **2048 MiB RAM, 0 logical CPUs and 5 GiB disk** by default. Adjust these values for your host before deploying.

## 1. Open VirtuFold

Open VirtuFold from the Windows Start menu, Linux application menu or macOS Applications. **VM overview** shows your resources. Use **Refresh host** to update the display.

![Open VirtuFold](images/workflows/lab-overview.png)

See [host capacity and minimum reserve](host-reserve.md) before allocating more VMs.

## 2. Choose or download an ISO

Open **Images → Find latest releases**, choose an OS and select **Download**. Wait until **Use ISO** appears. You can also select **Browse** or **Use existing ISO** during VM creation. Windows paths start from your Downloads folder.

![Choose or download an ISO](images/workflows/images.png)

## 3. Create a VM

Open **Virtual Machines → Create**. In **Basics**, enter a name, choose the guest profile, CPU and memory. Choose an available accelerator explicitly; software emulation (**TCG**) is slower.

![Create a VM](images/workflows/create-basics.png)

## 4. Choose firmware

For Windows 11, keep Secure Boot and TPM 2.0 enabled. If the profile is unavailable, follow the prerequisite message. A Windows 11 starting configuration is 4 CPUs, 8192 MiB RAM and a 64 GiB disk.

![Choose firmware](images/workflows/create-firmware.png)

## 5. Choose disks

Set **System disk (GiB)** and a controller supported by your guest. Keep the suggested controller unless you know the guest has the driver for another one.

![Choose disks](images/workflows/create-disks.png)

## 6. Choose VM networking

Select **Offline**, **Internet (NAT)** or a shared subnet. Add more NICs if needed. VMs that should share a network must select the same subnet.

![Choose VM networking](images/workflows/create-networking.png)

## 7. Choose hardware

Select display and other available hardware. Keep TPM enabled for Windows 11. You can change supported settings later while the VM is shut down.

![Choose hardware](images/workflows/create-hardware.png)

## 8. Choose the installer

In **Installation**, browse to your ISO or choose a downloaded image. In **Review + create**, check the settings and select **Create and start installation**. Use **Create without starting** if you want to prepare the VM first.

![Choose the installer](images/workflows/create-installation.png)

## 9. Review and start installation

Check the name, disk, network and ISO, then select **Create and start installation**. Complete the OS installer in the VM console. Install only onto the new virtual disk.

![Review and start installation](images/workflows/create-review.png)

## 10. Import: choose the source

Open **Virtual Machines → Import**. In **Source**, enter the absolute **Source file on host** path on the computer running VirtuFold and an **Imported VM name**. Shut down the source VM completely and keep it stopped until import finishes. Suspend/save-state is insufficient.

![Import: choose the source](images/workflows/import-source.png)

## 11. Import: configure the destination

Choose **Next → Destination**. A `.vbox` supplies CPU, memory, BIOS firmware and IDE/SATA controller settings. For a disk-only import, choose CPU, memory, firmware and a controller supported by the guest. On direct QEMU choose an available **Accelerator**; the imported VM starts disconnected. On libvirt choose **Virtual network**; disk-only imports support BIOS with SATA/VirtIO, and IDE requires direct QEMU.

![Import: configure the destination](images/workflows/import-destination.png)

## 12. Import: review and copy

Choose **Next → Review + import**. Check the settings, confirm that the source is shut down, then select **Import a copy**. Keep VirtuFold running during conversion. The original stays in place; the copied VM opens in **Overview**. Review **Configuration**, set networking and then start it. If import fails, read the error and correct the setup; valid form input remains available.

Supported sources are `.vbox` or standalone `.vdi`, `.vhd`/`.vhdx`, and self-contained monolithic `.vmdk`. A `.vbox` must use BIOS and exactly one standalone VDI referenced by a relative path inside its VM folder, with IDE/SATA and no TPM. Full `.vmx`, `.vmcx`, OVA/OVF, saved states, snapshot/checkpoint chains, split VMDK extents and encrypted containers are unsupported. Consolidate or decrypt in the source application first.

Source snapshot history, TPM state, firmware variables, Secure Boot settings, hardware IDs and network settings are not migrated. Direct-QEMU disk imports can use fresh UEFI variables without TPM. Keep recovery keys and independent backups: guest driver changes or boot repair may be needed.

![Import: review and copy](images/workflows/import-review.png)

## 13. View and control a VM

Open the VM and choose **Connect**. Click its screen to send keyboard and mouse input. **Open console** or **Open desktop** opens the separate viewer. The console works during firmware boot, installation and login without a guest network.

If the connected screen is black, select **Wake display**. If it stays black after a restart or display change, select **Reconnect console**.

For an existing Linux libvirt VM with inaccurate mouse positioning, shut down the VM and choose **Connect → Update console input (requires shutdown)**, then start it again.

![View and control a VM](images/workflows/connect.png)

## 14. View from another computer

Keep VirtuFold running on the host. Enable host SSH access: select **Enable remote viewing** in Windows setup, enable **Remote Login** on macOS, or configure an SSH server on Linux. On the other computer, run the SSH command shown under **Connect from another computer**, replacing the account and address. Keep it running. Select **Generate viewing link** and open that private link in the other computer’s browser. Links last 15 minutes. Use **Revoke viewing links** to disconnect shared viewers. Do not share links publicly.

![View from another computer](images/workflows/remote-viewing.png)

## 15. Boot the installed OS

Shut down the guest. Open **Installation media → Eject ISO**, then **Start VM**. To resume an incomplete installation, use **Continue setup**. To reattach media, use **Mount ISO** or **Mount installer copy**, as offered.

![Boot the installed OS](images/workflows/installation-media.png)

## 16. Change CPU, memory or devices

Shut down the VM, then open **Configuration → Edit hardware** (or **Edit CPU and memory**). Change the settings and save. Restart the VM to use them. Back up disks, firmware variables and TPM state together; never delete TPM state to fix a boot problem.

![Change CPU, memory or devices](images/workflows/hardware.png)

## 17. Create a snapshot

Shut down the guest completely, then open **Snapshots** in its VM blade. Enter a **Snapshot name** (1–100 characters), for example “Before system update”, and choose **Create snapshot**. Wait for **Snapshot created.** and the recovery point in the table; **Refresh snapshots** retries inventory after an error. Keep VirtuFold running during all snapshot operations.

Snapshots capture powered-off state without RAM. Direct QEMU copies all VM-owned files, including settings, owned disks, firmware variables and TPM state. Detach independent disks and NIC resources first; these resources are managed separately. Libvirt currently requires one managed BIOS disk without TPM/NVRAM. Snapshots consume local storage and are not off-host backups.

![Create a snapshot](images/workflows/snapshots-create.png)

![Snapshots](images/workflows/snapshots-list.png)

## 18. Restore a snapshot

With the VM shut down, select **Restore** beside the required recovery point and confirm. Changes since that snapshot are lost: current VM-owned disks, settings, firmware and TPM state are replaced together. Wait for **Snapshot restored. Review the VM configuration before starting.**, review **Configuration**, then start the guest. Never delete or regenerate TPM state to repair a boot problem.

If an operation fails, keep the VM stopped, read the error and use **Refresh snapshots**. Preserve existing files and independent backups before attempting recovery. See [recovery after an interrupted restore](snapshot-recovery.md).

![Restore a snapshot](images/workflows/snapshots-restore.png)

## 19. Delete a snapshot

Shut down the VM, select **Delete** beside the unwanted recovery point and confirm permanent deletion. Wait for **Snapshot deleted. Your current VM is retained.** The current VM remains; the deleted recovery point can no longer be restored.

![Delete a snapshot](images/workflows/snapshots-delete.png)

## 20. Create a virtual network

For host-local access VLANs or prepared Linux LAN VLANs, follow the [VLAN creation, attachment and ID-management guide](vlans.md).

Open **Virtual Networks → Create**. Enter a name and private address space, for example `10.40.0.0/16`. Select **Create VNet**. Avoid ranges already used by your LAN or VPN.

![Create a virtual network](images/workflows/create-vnet.png)

## 21. Create a subnet

Open **Subnets → Create**. Choose the parent VNet, enter a name and a smaller contained range, such as `10.40.1.0/24`. Choose **Internet · shared NAT / DHCP** for outbound access or **Isolated** for a private VM network. Isolated direct-QEMU networks need static guest addresses. Select **Create subnet**.

![Create a subnet](images/workflows/create-subnet.png)

## 22. Add a network interface

Where available, open **Network interfaces**, enter a name, model and network, then select **Create network interface**. Attach it to a stopped VM. Detach it before editing or deleting it. Use **Configuration** for NICs stored directly in a VM.

![Add a network interface](images/workflows/network-interfaces.png)

## 23. Add a data disk

Open **Disks → Create**, set its capacity and select **Create data disk**. Open the disk, choose a stopped **Target VM** and **Attach disk**. Start the guest and initialize the new disk inside its OS. Detaching preserves data; **Delete disk** permanently removes an unattached disk.

![Add a data disk](images/workflows/create-data-disk.png)

## 24. Start, stop or remove a VM

Open the VM blade. Use **Start VM**, **Shut down** or **Reboot VM**. **Reset VM** is immediate and can lose unsaved work. To remove a VM, shut it down and choose **Remove VM**. This deletes its owned disks, firmware and TPM state; independent data disks and the original ISO remain.

Removing a direct-QEMU VM also deletes its local snapshots. Libvirt storage removal may be blocked by snapshot references; remove only recovery points you no longer need before retrying.

![Start, stop or remove a VM](images/workflows/vm-overview.png)

## 25. Change appearance

Open **Settings** and choose **Dark**, **Light** or **High contrast**. You can also use the theme button at the top.

![Change appearance](images/workflows/appearance.png)

## 26. Use the terminal and OpenTofu

Builds containing provider **0.4.0** also offer **OpenTofu automation** in the sidebar: open a workspace without a shell, preview changes or teardown, then apply a reviewed saved plan. See the [managed workflow, recovery and upgrade guide](opentofu.md). Older installers retain the terminal workflow below.

OpenTofu is included in the installer and available in the VirtuFold terminal; no separate installation is needed. Select the **terminal icon** in the header (**Open terminal**), choose a **Sample configuration**, then **Start terminal**. This is a real host shell running as your desktop account, with access to your files and programs. A sample is copied into a new persistent workspace; it does not overwrite an existing lab.

For a VM sample, create `terraform.tfvars` with an absolute `iso_path` and an available `accelerator`. Run `tofu init`, `tofu validate`, `tofu plan -out=lab.plan`, then review and run `tofu apply lab.plan`. Use **Refresh resources** to reload the portal; it also refreshes periodically while connected. Start the created BIOS VM in the portal and install its OS.

Keep the workspace, state and lock file for future plans. Definition changes require replacement; the VM sample uses `prevent_destroy`. To remove a disposable lab, shut down its VM, explicitly remove that protection, review a destroy plan, then apply it. VM-owned data is permanently deleted. Closing the shell may interrupt commands; refresh inventory and check state before retrying. The terminal is owner-only and is not accessible through guest viewing links.

See the [complete commands, supported resources and recovery limits](examples/README.md) and executable [network](examples/network-only/main.tf) and [VM/network](examples/network-vm/main.tf) examples.

![Use the terminal and OpenTofu](images/workflows/terminal.png)

## 27. Deploy a complete two-VM lab

Use **VirtuFold (QEMU)** on Linux, or the direct-QEMU backend on Windows/macOS. In the terminal selector choose **Two VMs: OS setup and checks (direct QEMU)**. Create `terraform.tfvars` with `ssh_public_key` (your public key only) and an available `accelerator`, then run init, validate, plan and apply as described above.

This sample downloads a checksum-pinned Ubuntu image, creates `web` and `worker`, configures their OS/accounts and static lab networking with cloud-init, and waits for authenticated SSH and HTTP health checks. Worker readiness checks connectivity to web over the isolated lab subnet. Each guest also has its own outbound NAT management NIC. Readiness failure retains the VM and state for inspection. `tofu output lab` shows readiness and local SSH endpoints.

Review and apply a destroy plan to remove this disposable lab; cloud-image guests shut down gracefully before deletion. Keep configuration, state and lock files. See the [full automated lab, prerequisites and recovery instructions](examples/README.md#fully-automated-two-vm-lab) and [executable configuration](examples/two-vm-lab/main.tf). Automated guest setup currently requires direct QEMU; the ISO example remains available on libvirt.

New two-VM sample workspaces discover the latest supported Ubuntu LTS and save its dated image URL and checksum in `ubuntu-lts.auto.tfvars.json`. Apply downloads and verifies it automatically. Existing workspaces retain their pinned OS version; reconnecting does not upgrade or replace guests. Internet access is needed for discovery and the first image download.

![OpenTofu two-VM lab](images/workflows/automated-lab.png)
