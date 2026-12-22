# VirtuFold user guide

[English](en.md) · [Français](fr.md) · [Español](es.md) · [Italiano](it.md) · [Deutsch](de.md)

The button names below match the English app. Some options depend on your computer and installed runtime.

On Linux, choose **VirtuFold (QEMU)** for the hardware and network screens shown here. The regular **VirtuFold** launcher keeps your existing libvirt VMs.

## 1. Open VirtuFold

Open VirtuFold from the Windows Start menu, Linux application menu or macOS Applications. **Lab Overview** shows your resources. Use **Refresh host** to update the display.

![Open VirtuFold](images/workflows/lab-overview.png)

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

## 10. View and control a VM

Open the VM and choose **Connect**. Click its screen to send keyboard and mouse input. **Open console** or **Open desktop** opens the separate viewer. The console works during firmware boot, installation and login without a guest network.

If the connected screen is black, select **Wake display**. If it stays black after a restart or display change, select **Reconnect console**.

For an existing Linux libvirt VM with inaccurate mouse positioning, shut down the VM and choose **Connect → Update console input (requires shutdown)**, then start it again.

![View and control a VM](images/workflows/connect.png)

## 11. View from another computer

Keep VirtuFold running on the host. Enable host SSH access: select **Enable remote viewing** in Windows setup, enable **Remote Login** on macOS, or configure an SSH server on Linux. On the other computer, run the SSH command shown under **Connect from another computer**, replacing the account and address. Keep it running. Select **Generate viewing link** and open that private link in the other computer’s browser. Links last 15 minutes. Use **Revoke viewing links** to disconnect shared viewers. Do not share links publicly.

![View from another computer](images/workflows/remote-viewing.png)

## 12. Boot the installed OS

Shut down the guest. Open **Installation media → Eject ISO**, then **Start VM**. To resume an incomplete installation, use **Continue setup**. To reattach media, use **Mount ISO** or **Mount installer copy**, as offered.

![Boot the installed OS](images/workflows/installation-media.png)

## 13. Change CPU, memory or devices

Shut down the VM, then open **Configuration → Edit hardware** (or **Edit CPU and memory**). Change the settings and save. Restart the VM to use them. Back up disks, firmware variables and TPM state together; never delete TPM state to fix a boot problem.

![Change CPU, memory or devices](images/workflows/hardware.png)

## 14. Create a virtual network

Open **Virtual Networks → Create**. Enter a name and private address space, for example `10.40.0.0/16`. Select **Create VNet**. Avoid ranges already used by your LAN or VPN.

![Create a virtual network](images/workflows/create-vnet.png)

## 15. Create a subnet

Open **Subnets → Create**. Choose the parent VNet, enter a name and a smaller contained range, such as `10.40.1.0/24`. Choose **Internet · shared NAT / DHCP** for outbound access or **Isolated** for a private VM network. Isolated direct-QEMU networks need static guest addresses. Select **Create subnet**.

![Create a subnet](images/workflows/create-subnet.png)

## 16. Add a network interface

Where available, open **Network interfaces**, enter a name, model and network, then select **Create network interface**. Attach it to a stopped VM. Detach it before editing or deleting it. Use **Configuration** for NICs stored directly in a VM.

![Add a network interface](images/workflows/network-interfaces.png)

## 17. Add a data disk

Open **Disks → Create**, set its capacity and select **Create data disk**. Open the disk, choose a stopped **Target VM** and **Attach disk**. Start the guest and initialize the new disk inside its OS. Detaching preserves data; **Delete disk** permanently removes an unattached disk.

![Add a data disk](images/workflows/create-data-disk.png)

## 18. Start, stop or remove a VM

Open the VM blade. Use **Start VM**, **Shut down** or **Reboot VM**. **Reset VM** is immediate and can lose unsaved work. To remove a VM, shut it down and choose **Remove VM**. This deletes its owned disks, firmware and TPM state; independent data disks and the original ISO remain.

![Start, stop or remove a VM](images/workflows/vm-overview.png)

## 19. Change appearance

Open **Settings** and choose **Dark**, **Light** or **High contrast**. You can also use the theme button at the top.

![Change appearance](images/workflows/appearance.png)
