# Local virtual machine pages: design specification

| Field | Value |
| --- | --- |
| Document ID | VF-DES-001 |
| Status | Draft. Owner decisions recorded 2026-12-21. QEMU feasibility constraints recorded 2026-12-21. Not approved for release. Not implemented. |
| Date | 2026-12-21 |
| Product | VirtuFold local QEMU manager |
| Readers | Maintainers, implementers, testers, and documentation owners |
| Authors | UIX design and technical writing collaboration for this draft; QEMU feasibility review recorded in section 21 |

This draft describes a proposed interface and workflow for local virtual machines and related host resources. It does not change application behavior, qualify a platform, or approve a release. Historical UX drafts in `docs/design/selected-direction.md` and `docs/design/workflow-plan.md` remain earlier records. Where they conflict with this draft, this draft is the current proposal for list pages, resource pages, and create setup.

## 1. Purpose

VirtuFold manages local QEMU virtual machines on the user’s workstation. The proposed design gives operators a single inventory page, a dedicated page for each resource, and a guided create setup. The layout and workflow follow the resource-list, resource-page, command-bar, and left-menu pattern shown in the owner’s reference screenshots. Product labels, fields, and actions use VirtuFold and QEMU terms only.

The interface must keep Hyper-V Manager-style lifecycle work: create, install, start, connect, shut down, reconfigure while stopped, and remove. It must show genuine backend differences through capabilities and actionable messages. It must not simulate success.

## 2. Sources checked

Checked on 2026-12-21 against the working tree, not a published installer:

- `PROJECT_OVERRIDES.md` product direction and capability boundaries
- `docs/architecture/overview.md` and `docs/architecture/qemu-manager-milestones.md`
- `apps/desktop/src/main.tsx`, `PersistentVMs.tsx`, `HardwareEditor.tsx`, `Host.tsx`, `OsLibrary.tsx`, `style.css`
- `apps/desktop/scripts/capabilities.json`, `direct.mjs`, `persistent-vms.mjs`, `host.py`
- `docs/user/en.md` and released Linux screenshots in `docs/user/images/`
- Owner reference screenshots of a resource list, a selected-resource page, and a resource menu
- Owner direction: local QEMU VMs; reference products are inspiration only and are not named in the interface
- `apps/desktop/src/OsLibrary.tsx`, `apps/desktop/scripts/os-library.mjs`, and `apps/desktop/scripts/os-catalog.mjs`
- Owner decisions recorded in section 18 on 2026-12-21
- QEMU feasibility review on 2026-12-21 against `capabilities.json`, `direct.mjs`, `hardware.mjs`, `firmware.mjs`, `tpm.mjs`, `console.mjs`, `networks.mjs`, `network-gateway.mjs`, `vm_settings.py`, `persistent-vms.mjs`, `Host.tsx`, and `native/README.md`

Implementation facts below describe the working tree. Proposed behavior is marked as proposed. The feasibility review inspected source and capability contracts. It did not start a QEMU guest.

## 3. Users and tasks

Primary users are people running a local lab or learning host and guest management. They may already know Hyper-V Manager or similar inventory tools.

Core tasks:

1. Find a local VM and see its current state.
2. Create a VM from an installer ISO, including hardware choices.
3. Browse for an ISO, download a supported ISO, or reuse an ISO already on the host.
4. Start the VM and open its console to install the guest.
5. Shut the VM down, eject or remount media, and start the installed OS.
6. Change CPU, memory, disks, NICs, firmware-related settings, and media while the VM is stopped.
7. Create and inspect supporting local networks and independent data disks.
8. See foreign libvirt VMs without treating them as VirtuFold-owned.
9. Recover from a failed start, unknown ownership, or interrupted removal without losing the VM identity.

## 4. Current implemented interface

These are observed working-tree facts, not the proposed design.

- The shell already has a left resource navigation, breadcrumbs, **Refresh host**, and Dark / Light / High contrast themes.
- **Virtual Machines** shows an **Install from ISO** form, then a second inventory table.
- Create fields include VM name, installer ISO path, guest profile, virtual network, optional accelerator, CPU, memory, system disk, and optional serial or enhanced-session port.
- The create form currently expects an absolute ISO path. It has no **Browse** control.
- Direct QEMU create currently writes profile-default hardware. Controller, extra NICs, extra disks, display, boot order, and TPM are edited later on a stopped VM.
- Create offers **Create and start installation** and **Create without starting**.
- Persistent VM cards expose lifecycle, media, and hardware actions. The inventory table has separate search, state filter, and row actions.
- Search and filter apply to the table. They do not drive the persistent VM cards.
- Host inventory can list libvirt domains that VirtuFold does not own. The current table can offer console, start, and shutdown for those rows. Persistent installation, media, hardware, and removal controls apply to managed VMs.
- Linux libvirt and Windows/macOS direct QEMU expose different capabilities. The UI already reads `capabilities.json` and host inventory.
- **Images** can discover Ubuntu, Mint, Fedora, and FreeBSD releases, download a selected ISO into the service host’s `Downloads/VirtuFold/ISOs` folder, verify its SHA-256 checksum, cancel an active download, and pass a ready ISO path into the create form.
- Working-tree download support exists even though older milestone text still describes the library as unimplemented.
- Images currently lists ISO volumes and CD attachments. It does not provide a host file browser. Direct inventory names each VM installer copy `VM-NAME.iso`. Linux inventory lists managed installer volumes from the default pool, including `virtufold-<uuid>.iso`.
- Virtual Networks, Subnets, and Disks currently place create forms above inventory tables.
- Direct QEMU subnet create currently offers **Isolated** and **Internet · shared NAT / DHCP**. Isolated subnets use static guest addresses. Shared NAT requires a `/27` or larger CIDR and launches a diskless QEMU libslirp gateway. The current subnet form still shows an outbound NIC control for NAT on both backends. Direct inventory currently reports an empty host NIC list. Linux subnet create offers Internal and NAT, with an optional outbound NIC for NAT.
- `PROJECT_OVERRIDES.md` and `docs/architecture/qemu-manager-milestones.md` still describe shared-subnet NAT/DHCP as unimplemented. The working-tree code accepts and launches that mode. Guest DHCP, DNS, and Internet traffic remain unqualified.
- Released manuals and screenshots still describe an earlier Linux **Create persistent VM** form.

The current pages therefore mix create, per-resource management, and inventory. The proposed design separates those jobs.

## 5. Design principles

1. One inventory, one selected resource, one create setup.
2. Show only operations the current backend reports as supported.
3. Keep destructive and stopped-only actions explicit.
4. Preserve the VM if create succeeds and start fails.
5. Keep firmware and installer console access independent of guest networking.
6. Reuse the existing VirtuFold shell, tokens, themes, and form controls.
7. Use familiar list and detail conventions. Do not require hover to discover primary actions.
8. Name local resources with VirtuFold terms: local workstation, virtual machine, guest profile, installer ISO, QEMU accelerator, VNet, subnet, data disk.
9. Show foreign resources, and keep ownership-changing actions on VirtuFold-managed resources.
10. Let the user browse for an ISO, download a supported ISO, or reuse an existing ISO without retyping a path.

## 6. Information architecture

Keep the existing application navigation:

- Lab Overview
- Virtual Machines
- Virtual Networks
- Subnets
- Disks
- Images
- Settings

Proposed page types:

| Page | Purpose |
| --- | --- |
| Virtual machines | Inventory, filter, single selection, and list-level commands |
| Virtual machine | One VM: essentials, connect, network, disks, media, configuration |
| Create a virtual machine | Guided setup, including hardware fields, then open the new VM |
| Virtual networks | VNet inventory and list-level commands |
| Virtual network | One VNet: address space and child subnets |
| Create a virtual network | Name and address space |
| Subnets | Subnet inventory and list-level commands |
| Subnet | One subnet: parent, CIDR, mode, attachment network |
| Create a subnet | Parent VNet, CIDR, and mode |
| Disks | Data-disk inventory and list-level commands |
| Data disk | One independent disk: capacity, attachment, ownership |
| Create a data disk | Capacity for an independent QCOW2 disk |
| Images | ISO library: browse, download, reuse, and inspect installer images |

Breadcrumbs use the existing pattern, for example:

- `LOCAL WORKSTATION / VIRTUAL MACHINES`
- `LOCAL WORKSTATION / VIRTUAL MACHINES / LINUX-LAB`
- `LOCAL WORKSTATION / VIRTUAL MACHINES / CREATE`
- `LOCAL WORKSTATION / VIRTUAL NETWORKS / LAB-VNET`
- `LOCAL WORKSTATION / DISKS / DATA-DISK-NAME`

## 7. Virtual machines list

### 7.1 Layout

1. Page title **Virtual machines** and a short host description from capabilities.
2. Command bar: **Create**, **Refresh**, **Start**, **Shut down**, **Reboot** or **Reset**, **Delete**.
3. Optional host prerequisite notices: firmware, Windows 11 block, enhanced-session client, accelerator probe results.
4. Filter field **Filter for any field…** and a state filter.
5. Inventory table.
6. Empty, loading, and error states in the table region.

**Create** is the primary command. It opens the create setup. It does not leave a create form on the inventory page.

### 7.2 Table

Proposed columns:

| Column | Content |
| --- | --- |
| Name | VM name; activating the name opens the VM page |
| Status | Observed state text, not color alone |
| Ownership | Managed by VirtuFold, or Not managed by VirtuFold |
| Guest profile | Linux BIOS, or Windows 10 UEFI when that profile exists; blank or Unknown when inventory does not report a profile |
| Size | vCPU and memory |
| Network | Attached network labels |
| Disks | Count of system disk plus attached data disks when known |
| Media | ISO mounted or ISO ejected, when known |

The name is a real control, not a hover-only link. Keyboard users can open the VM from the name. Double-click on a running VM may still open the console, with a keyboard equivalent on the VM page.

Foreign libvirt VMs appear on this list. Their ownership column states that VirtuFold does not manage their files.

### 7.3 Selection and list commands

- Selection is single. The list does not support multi-select.
- No selection: **Start**, **Shut down**, **Reboot** / **Reset**, and **Delete** are disabled.
- One selected managed VM: commands enable according to observed state and capabilities.
- One selected foreign VM: **Delete** stays disabled. **Start**, **Shut down**, and console may enable only where the current host inventory already allows those actions. Media, hardware, and removal stay unavailable.
- Unknown state or unresolved ownership: conflicting and destructive commands stay disabled, with recovery text.

### 7.4 List states

| State | Presentation |
| --- | --- |
| Loading | Status text; table not treated as empty |
| Empty inventory | Explain that no local VMs exist; keep **Create** available if the backend allows it |
| Filter with no matches | Keep filters visible; say that no VMs match |
| Inventory failure | Preserve the backend error; offer **Refresh** |
| ISO import in progress | Show that import is running; other VMs remain usable |

## 8. Virtual machine page

Opening a VM replaces the inventory with that VM’s page. The application navigation remains. The VM page adds its own left menu.

### 8.1 Command bar

Proposed commands, shown only when the backend supports them:

| Command | Typical enablement |
| --- | --- |
| Connect | VM running; opens the Connect section |
| Start | VM shut off |
| Continue setup | Managed VM shut off and installer media mounted |
| Reboot VM | Linux guest-request reboot, VM running |
| Reset VM | Direct QEMU hard reset, VM running; confirmation required |
| Shut down | VM running |
| Delete | Managed VM shut off; confirmation required |
| Refresh | Always available |

**Connect** is the primary command while the VM is running. **Start** or **Continue setup** is primary while a managed VM is shut off.

Direct QEMU labels the reboot action **Reset VM** because the current backend performs a hard reset. Linux labels it **Reboot VM**.

A foreign VM page shows ownership clearly. It does not offer Delete, media changes, or hardware edits.

### 8.2 Left menu

Managed VM:

```
Overview
Connect
  Open console
  Open desktop
  Enhanced session          (only when the backend reports rdp)
Networking
  Network settings
Settings
  Disks
  Installation media
  Configuration
```

**Open console** and **Open desktop** both remain. They currently perform the same console action.

Foreign VM:

```
Overview
Connect
  Open console
  Open desktop
```

Menu items that the backend cannot perform stay visible only when an explanation helps the user. Otherwise omit them. Disabled items include the reason in text.

### 8.3 Overview

**Essentials** shows:

- Host: Local workstation
- Status
- Ownership
- Guest profile, when known
- Backend label from capabilities
- Accelerator, when the backend records one
- Size: vCPU and memory
- Network
- Media, when known
- Disks, when known
- Console type: native QEMU display or the Linux viewer

Property groups:

- **Virtual machine**: name, firmware family, architecture, ownership
- **Networking**: primary NIC, attached network, guest-address note
- **Size**: vCPU and memory

Guest IP, public address, DNS name, and cloud account fields are omitted unless inventory later reports a real local value.

### 8.4 Connect

- **Open console** and **Open desktop** launch the native QEMU display or Linux viewer.
- Firmware menus and the installer do not require a guest IP address.
- Windows create and start require a QEMU build with a GTK or SDL display. Linux opens `/usr/bin/virt-viewer`. macOS can bring the QEMU process forward; reopening a hidden display window is currently a Windows action.
- **Open enhanced session** appears only when the backend supports `rdp`, a forwarding port is configured, and the host client is available. Missing prerequisites show the inventory reason.
- VirtuFold stores no guest credentials.

### 8.5 Networking

Show each known NIC: model, attached network, and whether the VM must be shut off to change it.

Direct isolated networks state that guest addresses are static and that DHCP and routing are not provided. Direct shared NAT subnets show gateway, DNS, and DHCP range from inventory, and state that guest traffic is not yet qualified. Per-VM **Internet (NAT)** remains a separate user-mode NIC. Linux libvirt networks state Internal or NAT behavior from inventory. Bridged networking remains unavailable.

Foreign VMs show observed attachments only. They do not offer NIC edits.

### 8.6 Disks

Show the system disk and attached data disks, with ownership:

- System disk and other VM-owned disks are deleted with the VM.
- Independent data disks survive VM deletion.

Attach, detach, and controller changes require shutdown. Existing disks are not resized on this page.

### 8.7 Installation media

Show whether the installer copy is mounted.

- Direct QEMU: mount a local ISO or eject while shut off. Mount uses the same ISO chooser as create: browse, download, or reuse. The backend copies the selected file into the VM installer copy.
- Linux: remount the retained installer copy or eject while shut off. The current Linux backend rejects a different ISO path. Browse, download, and reuse of a different ISO stay unavailable on Linux media until replacement-ISO import exists.

After installation: shut down, eject, then start from disk. Reusing an ISO does not modify the original file. Each VM still receives its own installer copy when the backend copies media.

### 8.8 Configuration

Stopped-VM editing, using current backend support:

| Backend | Editable while shut off |
| --- | --- |
| Direct QEMU | CPU, memory, controller, display, boot order, NICs, owned disks, TPM when capable, enhanced-session port |
| Linux libvirt | CPU and memory on owned stopped VMs; full hardware editor is not claimed until implemented |

Changing a disk controller can prevent an installed guest from booting. The page states that before save.

Windows 11 remains unavailable. The reason comes from inventory.

## 9. Create a virtual machine

**Create** opens a full-page setup. The user can move by step tabs, **Previous**, and **Next**. **Review + create** is available from any step after required Basics fields exist.

After a successful create, VirtuFold opens the new VM page. If create succeeds and start or console fails, VirtuFold still opens that VM page and reports the failed stage.

### 9.1 Steps

| Step | Fields and decisions |
| --- | --- |
| Basics | VM name; guest profile; vCPU; memory; accelerator when required |
| Firmware | Profile consequences: BIOS or UEFI; firmware prerequisite text |
| Disks | System disk size; controller; optional additional owned data disks when the backend can create them |
| Networking | Explicit primary network; optional additional NICs and models when the backend can create them |
| Hardware | Display, boot order, TPM when capable |
| Installation | Choose an ISO by browsing, downloading, or reusing an existing image |
| Console | Create and start installation, or create without starting; optional serial or enhanced-session port |
| Review + create | Validation, summary, and the two create outcomes |

Hardware fields appear only when the selected backend can persist them at create. Direct QEMU already launches controller, display, boot order, NICs, extra disks, and optional TPM. Create must be extended to accept and persist those values; the current create path writes profile defaults. Linux create currently writes BIOS, q35, VirtIO disk and NIC, SPICE, and VGA, and accepts CPU, memory, system-disk size, network, and optional serial port. Linux create does not invent controller, extra NIC, display, boot-order, or TPM fields until that backend can store them.

### 9.2 Field rules

- VM name starts with a letter and uses letters, digits, underscores, or hyphens.
- Guest profiles come from capabilities. Windows 10 UEFI is offered only when firmware is available. Windows 11 stays visible and disabled with the backend reason.
- Direct QEMU requires an explicit available accelerator. Unavailable accelerators stay listed and disabled. VirtuFold does not select a fallback.
- Linux uses KVM and shows no accelerator selector.
- Primary network starts empty: **Choose connectivity explicitly**.
- Additional NICs, if offered, also require an explicit network. Direct QEMU may add a second NAT NIC for Internet access beside an isolated subnet. Direct shared NAT subnets may be selected when inventory lists them.
- An ISO is required. The selected file must be a readable ISO 9660 image on the service host.
- The Installation step offers **Browse**, **Download**, and **Use existing ISO**. Manual path entry remains available.
- Windows 10 UEFI defaults remain 4096 MiB memory and 64 GiB disk, with minima 2048 MiB and 32 GiB.
- Controller, display, boot order, and NIC model default from the guest profile and remain editable on backends that support those fields.
- Direct QEMU allows zero to eight NICs and at most four additional disks. IDE allows at most two additional disks when optical media is reserved.
- TPM is offered only for the Windows 10 UEFI profile when the matching native Windows runtime is available. Create must provision `NVChip` once. Stock Windows QEMU, Linux, and macOS do not offer TPM. Windows 11 stays blocked.
- Enhanced-session port requires Internet (NAT) on the direct backend.
- Additional owned data disks created with the VM are deleted with the VM. Independent disks remain a Disks-page resource.
- Windows create checks for a GTK or SDL display before writing the VM.

### 9.3 Create outcomes

**Create and start installation**

1. Create the VM, owned disks, hardware profile, and private installer copy.
2. Start the VM.
3. Open the console.
4. Open the new VM page.

If create succeeds and start fails, keep the VM, open its page, name the failed stage, and offer **Start** or **Continue setup**. Do not create a second VM.

**Create without starting** creates the VM and opens its page so the user can review hardware, disks, or media first.

The original ISO stays in place. Delete later removes owned disks and the installer copy only.

### 9.4 Create validation and progress

- Client checks catch empty required fields and obvious range errors.
- Backend errors remain visible and specific.
- While the ISO is copied, show progress text and keep other VMs usable.
- Cancel asks for confirmation if the form is dirty. Cancel does not create a VM.
- Hardware values that the selected QEMU build cannot provide fail with the backend device error.

### 9.5 ISO chooser

Create and, where the backend can mount a local ISO, Installation media use one chooser.

| Action | Behavior |
| --- | --- |
| Browse | Opens a host file dialog owned by the local VirtuFold service, running as the ordinary user. The dialog filters to `.iso` files and returns an absolute host path. QEMU has no file dialog. A browser file input is unused, because it does not provide a reliable host path for the create API. If the host dialog tool is missing, Browse stays disabled with that reason, and Download, Use existing ISO, and Manual path remain available. |
| Download | Opens the supported release list: Ubuntu Desktop, Linux Mint Cinnamon, Fedora Workstation, and FreeBSD, x86-64. Download starts only when the user selects it. Progress, cancel, checksum failure, and interrupted download remain visible. A verified ISO becomes reusable. |
| Use existing ISO | Lists reusable images already on the host: verified library downloads, original ISO paths the user previously selected, and recently used ISO paths that still exist. Inventory ISO volumes may also appear, labeled by ownership. A VM installer copy is labeled as that VM’s private copy. Selecting any listed file fills the ISO field; create then copies that file into the new VM. |
| Manual path | Remains available for an absolute path the user already knows. |

Rules:

- The chooser reads files on the service host, not the browser computer, when those differ.
- Browse cancel leaves the previous ISO selection unchanged.
- Download does not start from catalog discovery alone.
- An existing library file is not overwritten. If the same release is already present and verified, **Use existing ISO** is the primary action.
- Checksum verification applies to library downloads. A browsed or reused local ISO is checked as a readable ISO 9660 image. VirtuFold does not claim publisher-signature verification.
- The original ISO stays in place. Create copies it into the VM. Later reuse of the same original ISO is allowed.
- Prefer verified library downloads and original user ISOs. A VM installer copy is a private VM file. Reusing it copies that file; it does not share media with the source VM.
- If a listed ISO is missing or unreadable, the chooser shows that error and does not select it.

## 10. Networks, subnets, and disks

Virtual Networks, Subnets, and Disks use the same list-and-detail pattern in the same implementation pass as the VM pages.

### 10.1 Virtual networks list

Command bar: **Create**, **Refresh**, **Delete**.  
Columns: Name, Address space, Subnets, Ownership.  
**Create** opens the VNet create setup. Selecting a name opens the VNet page.  
**Delete** is available only for an empty managed VNet.

### 10.2 Virtual network page

Essentials: name, CIDR, child subnet count.  
Child subnet names open the subnet page.  
**Delete** remains blocked while child subnets exist.

### 10.3 Subnets list

Command bar: **Create**, **Refresh**, **Delete**.  
Columns: Name, Parent VNet, Address space, Attachment network, Mode, State.  
Foreign or unmanaged host networks remain visible and are labeled as not managed.

### 10.4 Subnet page

Essentials: parent VNet, CIDR, mode, attachment network, gateway and DHCP values from inventory, attached VMs.  
Direct isolated subnets state static guest addresses. Direct shared NAT subnets show gateway, DNS, and the 16-lease DHCP range from inventory, and state that guest traffic is not yet qualified. Linux Internal and NAT state the inventory behavior.  
**Delete** requires detached VMs. Interrupted removal offers **Resume removal**.

### 10.5 Disks list

Command bar: **Create**, **Refresh**, **Attach**, **Detach**, **Delete**.  
Columns: Name, Capacity, Attached VM, Ownership.  
Independent managed disks survive VM deletion. Unmanaged volumes may appear and stay unlabeled as VirtuFold-owned.

### 10.6 Data disk page

Essentials: name, capacity, attachment, file ownership.  
**Attach** requires a selected stopped managed VM. **Detach** preserves the file. **Delete** is permanent and requires confirmation.

### 10.7 Create setups

**Virtual network.** Fields: VNet name, address space (CIDR). Review states that a VNet groups address space and does not by itself provide routing. After create, open the new VNet page.

**Subnet.** Fields: parent VNet, subnet name, CIDR, mode. Linux NAT also offers outbound NIC. Direct QEMU offers Isolated and shared NAT / DHCP when the backend accepts those modes. Isolated mode states static addresses and no DHCP. Shared NAT requires `/27` or larger, uses QEMU user-mode networking for gateway, DNS, and DHCP, and does not offer a host outbound NIC. The page states that guest DHCP and Internet traffic are not yet qualified. Bridging stays unavailable. After create, open the new subnet page.

**Data disk.** Fields: capacity in GiB. The disk is created unattached. After create, open the new disk page.

## 10.8 Images

**Images** is the ISO library page.

Command bar: **Browse**, **Find latest releases**, **Refresh**.  
The page lists verified downloads, in-progress downloads, and ISO volumes already known to the host.

- **Browse** uses the same host file dialog as create and can add a local ISO to the reusable list for this session.
- **Find latest releases** discovers supported images. It does not download them.
- A ready ISO offers **Use for new VM**, which opens create with that ISO selected.
- Download progress, cancel, checksum failure, missing file, and interrupted download stay on this page.
- ISO volumes and CD attachments remain visible. Appearance in that list does not mean VirtuFold downloaded the file. A VM installer copy is labeled as that VM’s private copy.

## 11. Capability and state rules

The UI derives actions from `capabilities` and observed inventory.

| Condition | UI result |
| --- | --- |
| Operation absent from capabilities | Hide or disable with reason |
| Managed VM running | Allow connect, reboot/reset, shut down; block hardware, media, and delete |
| Managed VM shut off | Allow start, media, configuration, delete |
| Foreign VM | Show the VM; block delete, media, and hardware edits |
| Unknown or error state | Block lifecycle and removal; show recovery text |
| Interrupted removal | Show **Resume removal** with confirmation |
| Accelerator unavailable | Block create and start; show probe reason |
| Firmware missing | Disable Windows 10 UEFI; show firmware reason |
| RDP client missing | Disable enhanced session; show client reason |
| Hardware field unsupported by backend | Omit the field; do not show a fake control |
| ISO download unsupported or catalog failed | Keep Browse and Use existing ISO; show the download error |
| Host file dialog unavailable | Disable Browse with the missing-tool reason; keep Download, Use existing ISO, and Manual path |
| Linux replacement-ISO mount unimplemented | Offer remount of the retained installer copy only |
| Windows QEMU lacks GTK or SDL | Block create and start; show the display reason |
| Native TPM runtime missing | Omit TPM; show the runtime reason on Windows 10 UEFI |
| Direct shared NAT listed by inventory | Allow selection; show unqualified guest-traffic text |
| Bridging requested | Keep unavailable; show the host-adapter prerequisite |

Accepted power requests are not completed transitions. The page waits for observed state or reports that the guest has not reached it.

## 12. Content and labels

Use the existing English UI labels where they already exist:

- Create and start installation
- Create without starting
- Open console
- Open desktop
- Continue setup
- Start VM
- Shut down
- Reboot VM / Reset VM
- Eject ISO
- Remove VM / Delete, with confirmation text that names owned disks and the installer copy

Proposed new labels:

- Virtual machines
- Create
- Filter for any field…
- Connect
- Network settings
- Installation media
- Configuration
- Review + create
- Managed by VirtuFold
- Not managed by VirtuFold
- Browse
- Download
- Use existing ISO
- Use for new VM
- Find latest releases

**Open console** and **Open desktop** both remain, even though they currently perform the same console action.

Confirmation text for delete must say that owned disks and the installer copy are removed, and that the original ISO and independent data disks remain.

## 13. Visual and component guidance

Reuse the current shell:

- Existing sidebar, top bar, breadcrumbs, themes, and focus outline
- Existing primary, secondary, table, form, and status styles
- Existing semantic tokens for background, surface, text, line, and status

New reusable pieces:

- Command bar
- Filter row
- Inventory table with single-row selection
- Resource page menu
- Essentials definition list
- Property group
- Create step tabs
- Review summary

Narrow layouts keep commands and filters usable. The resource menu may stack above content. Long names and paths wrap. Status is always written as text.

Do not introduce a new component library for this design.

## 14. Accessibility

- Use headings, landmarks, tables, labels, and buttons with accessible names.
- Keep a visible focus indicator in all three themes.
- Make list selection and resource opening possible from the keyboard.
- Associate errors with fields and announce operation status.
- Do not rely on color alone for running, shut off, ownership, or error.
- Confirm destructive actions and restore focus afterward.
- Support browser zoom and long translated manual text; UI labels remain English unless a later localization project changes that.
- Provide text reasons for disabled commands.

This draft is not an accessibility conformance claim. Keyboard and assistive-technology checks remain required after implementation.

## 15. Empty, error, and recovery paths

| Situation | Required behavior |
| --- | --- |
| Service unavailable | Tell the user to start the local service |
| Create failed | Keep entered values; show the backend error |
| Create succeeded, start failed | Keep the VM; open its page; identify the failed stage |
| Console failed after start | Keep the running VM; open its page; report the console error |
| Shutdown requested | Wait for shut off; do not enable delete early |
| Unknown ownership | Block conflicting actions; tell the user to refresh and inspect the host |
| Delete interrupted | Offer **Resume removal** |
| Missing network | Direct the user to Virtual Networks or Subnets |
| Foreign VM selected | Explain that VirtuFold does not own its files |
| Browse cancelled | Keep the previous ISO selection |
| Download failed or checksum mismatch | Keep the failed job visible; do not offer the file as ready |
| Selected ISO missing | Block create or mount; ask the user to browse, download, or choose another ISO |

## 16. Out of scope for this draft

- Cloud accounts, regions, public addresses, identity, tags, and billing
- Snapshots, migration, live hot-plug, and disk resize
- Windows 11 enablement and Secure Boot
- Bridged networking
- Qualification of direct shared-subnet NAT guest traffic
- Linux full hardware editing, Linux replacement-ISO import, Linux UEFI, and TPM on Linux or macOS
- Independent reusable NIC resources
- Pause, save, and force-stop, until those operations exist
- Multi-select list commands
- User-manual rewrites, which wait until the interface is implemented
- Claiming usability-test results or platform qualification

## 17. Assumptions

- The owner wants the reference list-and-detail workflow for local QEMU VMs and related host resources.
- Existing start, console, media, hardware, network, and disk APIs remain the implementation base, except that create must be extended to accept supported hardware fields.
- Capability contracts continue to govern visible operations.
- Images, create, and supported mount actions share one ISO chooser: browse, download, and reuse.
- Browse uses a local host file dialog so the service receives an absolute path.
- Direct shared NAT may appear when the working-tree backend lists it. The pages do not claim qualified guest Internet from that mode.
- QEMU feasibility in section 21 limits which proposed fields each backend can persist.
- English UI labels remain the source labels for the five manuals.
- Foreign libvirt VMs remain visible and are not treated as VirtuFold-owned.

## 18. Owner decisions

Recorded 2026-12-21 from the owner’s answers to the earlier open questions:

| ID | Decision |
| --- | --- |
| D1 | Create accepts hardware fields that the selected backend can persist. Direct QEMU create is extended for controller, display, boot order, NICs, additional owned disks, and TPM when capable. Linux create keeps CPU and memory until full hardware persistence exists. |
| D2 | Inventory selection is single. List commands act on one selected resource. |
| D3 | **Open console** and **Open desktop** both remain. |
| D4 | Foreign libvirt VMs appear on the inventory and can be opened. Delete, media, and hardware edits stay limited to VirtuFold-managed VMs. |
| D5 | Virtual Networks, Subnets, and Disks move to the same list-and-detail pattern in the same implementation pass. |
| D6 | After create, VirtuFold opens the new VM page. Related resource creates open the new resource page. |
| D7 | Create, Images, and supported media mount allow browsing for an ISO, downloading a supported ISO, and reusing an existing ISO. Manual path entry remains available. |

No remaining product decisions from the earlier list are open. Implementation details that still depend on backend work are stated in sections 8.7, 8.8, 9.1, 9.5, 11, and 21.

QEMU feasibility recorded on 2026-12-21 does not change D1–D7. It records which of those decisions the current backends can carry, and which remain blocked until later backend work.

## 19. Proposed review checks

These are design-review checks, not completed tests:

1. A reviewer can move from inventory to a resource page and back without losing host context.
2. Create, start, console, shutdown, eject, and disk boot remain possible with the proposed pages.
3. Create can set supported hardware fields, and Review shows those values.
4. Create can browse for an ISO, download a supported ISO, or reuse an existing ISO.
5. Capability differences between Linux and direct QEMU remain visible, including Linux retained-copy remount and direct replacement-ISO mount.
6. Failed start preserves the VM and opens its page.
7. Unknown ownership blocks delete and reconfigure.
8. Foreign VMs are visible and cannot be deleted as VirtuFold-owned resources.
9. Keyboard users can create, open, connect, browse, and cancel.
10. Dark, Light, and High contrast themes keep text and focus readable.
11. VM installer copies are labeled as private copies, and original ISOs remain reusable.
12. Direct shared NAT, when offered, shows unqualified guest-traffic text. Bridging stays unavailable.

## 20. Implementation note

No application code is changed by this draft. Implementation, browser checks, native guest checks, and manual updates are separate later work. Recording owner decisions or QEMU feasibility constraints does not approve a release or close acceptance gates.

## 21. QEMU feasibility

Recorded 2026-12-21 from source inspection of the working-tree backends. No QEMU guest was started for this review. Mocked tests, native smoke scripts, and earlier milestone evidence are separate records and are not treated as new qualification.

### 21.1 Possible with the current backends, or with UI and API wiring

- List and detail pages over existing inventory.
- Create from a readable ISO 9660 file, copy that file into the VM, leave the original unchanged, and reuse the same original ISO later.
- Start QEMU, open the native console or Linux viewer, shut down, eject media, and boot from disk.
- Direct QEMU: explicit WHPX, HVF, or TCG, with no silent fallback.
- Linux: libvirt with KVM, BIOS, VirtIO disk and NIC, and `virt-viewer` console.
- Windows 10 UEFI on direct QEMU when matching EDK II firmware files exist.
- Stopped-VM hardware edits on direct QEMU: controller, display, boot order, up to eight NICs, up to four extra disks, and optional TPM when the native runtime is present.
- Direct QEMU mount of a different local ISO while the VM is shut off.
- Download of Ubuntu, Mint, Fedora, and FreeBSD ISOs, with SHA-256 verification.
- Foreign libvirt VM listing.
- Networks, subnets, and independent QCOW2 disks as local resources.
- Direct shared NAT subnet create and gateway launch, as implemented in the working tree.

### 21.2 Possible after VirtuFold backend work

| Spec item | Backend finding |
| --- | --- |
| Hardware fields at create | Direct QEMU already accepts these devices at launch. Create currently writes profile defaults. Create can persist the same hardware schema the stopped-VM editor already validates. |
| Extra disks at create | `qemu-img` can create them. IDE keeps the current extra-disk limit when optical media is reserved. |
| TPM at create | Possible on Windows with the matching native runtime. Create must provision `NVChip` once and preserve that state. |
| Browse for ISO | The local service can open a host dialog and return an absolute path. Linux and macOS need a working host dialog tool. |
| Reuse existing ISOs | Any readable host ISO 9660 file can be copied. Prefer library downloads and original user ISOs. Label VM installer copies as private files. |
| Linux CPU and memory at create | Already supported. |
| Direct shared NAT on the proposed subnet pages | Working-tree create and launch exist. Guest DHCP, DNS, and Internet still need qualification. |

### 21.3 Unavailable on the current backends

These stay disabled or omitted:

- Windows 11, which needs enrolled Secure Boot plus qualified TPM install and login.
- Linux full hardware at create or edit. Linux configure currently allows CPU and memory only.
- Linux mount of a different ISO. Linux remounts the retained installer copy only.
- Linux UEFI, TPM, and Windows profiles.
- Bridged or TAP networking.
- Live hot-plug, snapshots, and disk resize.
- Secure Boot on the current Windows 10 UEFI profile.
- TPM on Linux or macOS, and TPM on stock Windows QEMU.
- Accelerated x86 guests on Apple Silicon. TCG remains an explicit choice.

### 21.4 Source conflicts to keep visible

- `PROJECT_OVERRIDES.md` and `docs/architecture/qemu-manager-milestones.md` still say shared-subnet NAT/DHCP is unimplemented. Working-tree `networks.mjs`, `network-gateway.mjs`, and `Host.tsx` accept and launch that mode. This draft follows the working tree for visible controls and does not treat that code as qualified guest networking.
- Older milestone text still describes the OS download library as unimplemented. The working tree already downloads and verifies those ISOs.
- Direct inventory lists each VM installer copy as an ISO volume. Those files are private VM media.
