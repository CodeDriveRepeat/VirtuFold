# Reopening and recovering VirtuFold

Open the normal application shortcut again to reopen a running manager. VirtuFold verifies the existing instance before asking it to open the browser. It will not open another application merely because that application occupies the same port.

On Linux, the normal launcher uses libvirt and **VirtuFold (QEMU)** uses the direct backend. If one backend is already using the manager port, quit that manager before opening the other. Advanced users can run a separate manager with a different `VIRTUFOLD_PORT`.

## Quit the manager

Use **Settings → Application → Quit VirtuFold manager**. A confirmation explains that consoles, local terminals and installer downloads will close, while running VMs keep running under their own supervisors. Quit refuses while a resource-changing API request is still in progress; wait for it to finish and retry.

From a source checkout, `npm start -- --quit` quits the matching backend. On Linux the installed command is `virtufold --quit`, or `virtufold --backend=direct --quit` for the QEMU backend. Use the same `VIRTUFOLD_PORT` as the manager. Shut down guests as well before updating or uninstalling the application: quitting the manager alone does not stop them.

## Interrupted operations and host restarts

New resource locks record the host machine and boot identities, process birth identity and a unique ownership token. On Linux and Windows, verified locks from an earlier boot of the same host are retired automatically when the resource is next inspected or used. A dead manager's short-lived registry or configuration lock can also be recovered when its process identity proves that it is no longer the owner. PID reuse does not establish ownership. Do not manage the same VM folders concurrently from different hosts, including cloned hosts: synchronization is local to the host, and cloned system identities may not be unique.

A manager restart reconnects to surviving VM and network supervisors. On Windows, use **Restart** for a full boot change; Fast Startup shutdown/power-on may retain the old boot identity. A supervisor that disappears during the same host boot may leave a QEMU or TPM child alive; VirtuFold deliberately keeps that ambiguous ownership blocked. Loss of the control connection alone is not permission to reuse a guest disk.

Locks created by older versions without ownership metadata, malformed metadata, unavailable system identity information and interrupted snapshot-restore journals remain protected for manual diagnosis. macOS automatic recovery is not enabled by this change. Never delete VM disks, firmware, TPM state or an unresolved lock as a repair shortcut. Preserve the resource directory and the displayed error, and get help checking process ownership before attempting repair. Keep independent backups of important guests.

## Linux virtual-network access

Shared-network data connections must belong to the same Linux account as the network worker before any Ethernet frames can be sent or received. A lookup failure rejects the connection. This protects against other unprivileged local accounts; it does not isolate mutually untrusted applications running as the same account or a privileged administrator.

Network workers already running from an older version retain their old implementation. Shut down the guests and perform a full host restart after upgrading before relying on the new access boundary. Installing new files does not replace a detached worker that is still running.
