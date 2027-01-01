# Manage access VLANs and LAN attachments

Use **Virtual Networks → VLANs** to create an access VLAN network, inspect its attachment and member VMs, change its VLAN ID or remove an unused network. Guests send untagged Ethernet frames through their selected network. This example uses **Studio** (VLAN **42**) and **Backup** (VLAN **43**).

![Light-mode VirtuFold VLAN management with Studio 42 and Backup 43](screenshots/vlan-management.png)

## Choose the connection type

| Connection | Requirements and behavior |
| --- | --- |
| Host-local access VLAN | Direct QEMU on Linux or Windows. Each VLAN network uses a separate host-local virtual Ethernet switch. No physical uplink, gateway or DHCP service is supplied. Configure static guest addresses. |
| Linux LAN access VLAN | Linux libvirt 11 or newer and an eligible prepared VLAN-filtering Ethernet bridge. Guest access ports belong to the chosen VLAN. The bridge uplink and physical switch must already permit that VLAN. Use the addressing services supplied by that LAN, or configure static addresses according to its policy. |
| Prepared Linux LAN | An eligible wired bridge or macvtap attachment. A prepared VLAN subinterface can supply a tagged uplink when per-guest VLAN tagging is unavailable. Its VLAN ID is controlled by the host administrator. macvtap guests can require a separate interface for direct communication with the host. |
| Prepared Windows TAP bridge | An existing TAP/physical-LAN bridge and its external addressing policy. This is separate from direct-QEMU host-local VLANs; physical trunk configuration remains with the Windows adapter and upstream switch. |

A host-local VLAN does not put traffic onto a physical VLAN trunk. Linux LAN VLANs depend on upstream routing and firewall rules for communication between VLANs. The host is trusted, and an additional VM NIC can provide another path out of either network.

## Create Studio and Backup networks

1. Open **Virtual Networks** and find **VLANs → Create access VLAN**.
2. Enter `Studio` in **VLAN network name** and `42` in **VLAN ID**. Valid IDs are **1–4094**.
3. On Linux libvirt, choose the prepared **LAN bridge**. If no eligible bridge is offered, have the host administrator prepare a VLAN-filtering wired bridge and the matching switch/uplink policy. The app does not configure that physical policy.
4. Select **Create VLAN**. Check the new row's **VLAN ID**, **Network**, **Attachment** and **VMs** fields. If the request fails, read its error and refresh host inventory before retrying.
5. Repeat with name `Backup` and ID `43`.

The direct backend shows a local-switch attachment. The libvirt backend shows its configured LAN attachment. Observed foreign networks can appear in inventory; that does not make them owned or editable by VirtuFold.

## Attach a VM and configure its address

1. Gracefully shut down the VM before changing its virtual NICs.
2. With direct QEMU, select the new named network on a supported stopped VM's NIC in its networking/hardware settings. With libvirt, select the network during VM creation. An independent NIC resource must be detached before changing that resource's network.
3. Start the VM and open its console. For a host-local VLAN, configure a usable static address and matching subnet mask inside each guest that should communicate. No address is assigned by the VLAN itself. For an external Linux LAN, use its existing DHCP service or administrator-supplied static addressing.
4. Verify the intended guest-to-guest or LAN application connection. Check all other VM NICs, routes and guest firewalls before assessing isolation. A matching VLAN ID or displayed membership alone does not prove connectivity or access control.

### Check host-local isolation with three guests

Use three disposable guests with one NIC each and no default gateway. Keeping the IP subnet the same makes VLAN membership the variable in this test.

| Guest | Network | Static guest address |
| --- | --- | --- |
| A | Studio (42) | `192.0.2.11/24` |
| B | Studio (42) | `192.0.2.12/24` |
| C | Backup (43) | `192.0.2.13/24` |

Allow ICMP echo on the test interfaces. From A, ping B and C. B should reply and C should time out. Repeat from B to A and from C to A. Then shut down C, move its NIC to Studio, and restart it with the same address. A and C should now receive replies in both directions. If the same-VLAN checks fail, verify guest addressing, link state and firewall settings before interpreting a timeout as isolation.

## Change Studio from VLAN 42 to 44

Changing an ID requires an unused application-owned network with one VLAN tag. A stopped VM still holds its saved NIC attachment. Independent NIC resources can also reference the network.

1. Shut down affected VMs. Record the current NIC attachments and the intended replacement policy.
2. Remove Studio from every VM NIC configuration and detach/edit independent NIC resources that reference it. Preserve the VMs and disks; deleting a VM is not required to free a network reference.
3. For a Linux LAN VLAN, prepare the upstream bridge/switch policy for ID `44` before reconnecting guests.
4. In the Studio row, select **Edit VLAN ID**. Enter `44` in **New VLAN ID**, review the value and select **Save VLAN**. **Cancel** leaves the ID unchanged.
5. Check the refreshed row, reconnect supported guest NICs to the named network and start the guests. Verify addressing, routes and application connectivity again.

![Light-mode VirtuFold Studio VLAN edit with ID 44 entered before saving](screenshots/vlan-edit.png)

If editing is disabled, inspect membership, independent NIC references, ownership and backend capabilities. Networks with multiple observed tags are not editable through this single-access-VLAN control. Preserve unresolved ownership state rather than bypassing its checks.

## Remove an unused VLAN network

1. Shut down its VMs and remove all saved VM/independent NIC references to the network.
2. Select **Remove VLAN** on the application-owned row and review the named network in the confirmation.
3. Confirm removal and check inventory. The action removes the managed virtual network, not the VM disks or the physical switch's configuration.

Keep any external LAN/VLAN policy changes under the host/network administrator's control. Do not remove unrelated host bridges, interfaces or switch VLANs to resolve a disabled application action.

## Connect to a prepared Linux LAN

Where offered, expand **Connect to a prepared Linux LAN**. Enter **Network name**, choose the eligible **Host attachment** and select **Create LAN network**. A listed uplink VLAN is an observation of its prepared interface, not a guest tagging control. Guests joining this network follow its external addressing/firewall policy. An empty list means no eligible active wired uplink or prepared LAN bridge was detected.

## Check host protection

Open **Virtual Networks → Host firewall and antivirus → Check host protection**. Linux reports service-manager observations, including firewall services and available ClamAV components. Windows reports Defender real-time protection and effective-policy firewall profile enablement where readable.

An unknown result means the check could not establish a state. These observations do not configure protection or establish effective traffic filtering. Review active interface profiles/rules, guest protection, host trust and physical-switch configuration separately.
