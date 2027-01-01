# Manage VLANs and LAN attachments

Open **Virtual Networks → VLANs** to create a VLAN, see its attachment and member VMs, change its ID or remove its network.

1. Enter a unique network name and a VLAN ID from **1 to 4094**. Choose a bridge when using Linux libvirt.
2. Select **Create VLAN**. For the direct backend, select the new network on a stopped VM's NIC in its hardware settings. On libvirt, select the network when creating the VM. Configure addressing inside the guest or use the DHCP service already present on the external LAN.
3. To change the VLAN, detach the network from VM configurations and independent NICs first. Select **Edit VLAN ID**, enter the new ID and save. Use **Remove VLAN** to delete an unused application-owned network.

## Choose the isolation boundary

- **Host-local access VLAN** on the direct backend uses a dedicated virtual Ethernet switch per VLAN. Access ports accept untagged guest traffic. Each VLAN has its own broadcast domain and no gateway or DHCP server. The host is trusted. A VM with an additional NIC can have another path out.
- **Linux LAN access VLAN** uses a prepared, VLAN-filtering Linux Ethernet bridge and libvirt 11 or newer. The VM's access port is assigned the selected VLAN. The host bridge uplink and physical switch must already carry that VLAN. Upstream routing and firewall rules determine whether other VLANs can reach it.
- **Prepared Linux LAN** offers a standard Layer 2 bridge or a macvtap attachment on an eligible wired interface. A prepared VLAN subinterface can provide the tagged uplink where per-guest tagging is unavailable. Its VLAN ID is managed by the host administrator. Plan a separate interface if a macvtap guest needs direct host communication.
- **Prepared Windows TAP bridge** connects guests to the external LAN using its existing bridge and addressing. Windows host-local VLANs are available separately through the direct backend. Physical trunk configuration stays with the Windows adapter and upstream switch.

## Check host protection

Open **Virtual Networks → Host firewall and antivirus → Check host protection**. Linux reports service-manager observations, including firewall services and available ClamAV components. Windows reports Defender real-time protection and the effective-policy firewall profile enablement where readable. An unknown result means the check could not establish a state. Review the active interface profile, rules, guest firewall and physical switch separately for a security assessment.
