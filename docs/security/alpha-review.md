# Veyra alpha security engineering review

> Historical/versioned record: original decisions, dates and verification statuses below are preserved. Read [current documentation status](../README.md) for implemented behavior and later evidence; this record is not current release approval.


Scope: defensive static review of apps/desktop/scripts/{serve,host,persistent-vms,temporary-vms,resources,launcher} and package.json. No active probing, exploitation, dependency advisory lookup, or host changes performed. Findings are code-based risks, not demonstrated attacks. This review precedes red-team testing.

## Release-blocking findings

### H1 — Local HTTP service does not authenticate the OS user

`serve.mjs:158-159` returns the global bearer token to any local HTTP client. Host and Origin checks protect against browser-origin requests but do not identify a local OS account. A different local account/process can obtain the service capability and exercise the service user's libvirt permissions. Existing-VM start/shutdown routes target any known domain UUID. Loopback binding alone is not a user boundary.

Fix: establish a per-user bootstrap secret delivered through a private launcher/session mechanism; never issue it from an unauthenticated endpoint. Use a Unix socket with peer-user checks or equivalently authenticated broker where possible; authenticate every inventory and mutation request. Validate state/runtime directory ownership and permissions, refuse root execution, document the trusted same-user process boundary. Add tests proving an unauthenticated local client cannot acquire a session or mutate host resources. Keep the broker ordinary-user and use libvirt's existing authorization rather than privileged broad helpers.

### H2 — Network managed marker is application-wide, not owner-scoped

`host.py:43,64,179-192` permits removal based on a shared XML metadata marker. It stores no per-user ownership record comparable to VM/disk manifests. Two authorized local users running Veyra could remove each other's unused managed networks through the app. This is particularly relevant while H1 permits account confusion.

Fix: record exact network UUID, owner identity and creation provenance in a private persistent registry; require both registry ownership and matching XML identity before destructive changes. Treat external or other-user networks as read-only. Test cross-user/foreign-marker rejection.

### H3 — Destructive reference checks do not cover all storage relationships

`host.py:150-155` checks direct file/volume references; `persistent-vms.mjs:159-166` checks textual volume names in domain block listings. Neither establishes whether another QCOW2 overlay uses the volume as a backing file, or whether a snapshot/other storage relationship requires it. An apparently unattached Veyra disk may still be necessary to another guest's storage chain. Serializing application mutations cannot serialize external libvirt clients.

Fix: conservative refusal where complete dependency/ownership evidence is unavailable; inspect canonical libvirt storage identities, backing chains and supported snapshot references before removal, revalidate at execution, and use a clearly documented exclusive-management policy or quarantine stage. Add backing-chain and inactive/live reference regression fixtures. Do not advertise general safe disk deletion until this is addressed.

## Additional actionable findings

- **M1: incomplete deletion recovery.** `persistent-vms.mjs:168-171` undefines the domain before deleting both volumes. If a deletion fails, the manifest remains but `inspect()` requires the now-absent domain, preventing normal retry. `host.py:157-158` similarly deletes a volume before removing its record. Add a durable operation journal with idempotent cleanup/reconciliation; exercise failure after every destructive step.
- **M2: temporary ownership is lost at restart.** Temporary VM/resource ownership is only in memory. Defined VMs/files can survive a process crash but become unmanageable through the temporary API. Persist private manifests before creation, reconcile exact identities at startup, and offer explicit recovery; never sweep resources based solely on name prefixes.
- **M3: local file validation and use are separate.** `persistent-vms.mjs:45-60,84` validates an opened ISO, closes it, then uploads by pathname. Temporary kernel/initrd operations similarly stat then copy and chmod copies world-readable. Pin input identity through a file handle or private verified staging copy, use least-readable permissions compatible with libvirt, and consider metadata/backing-file sensitivity. A short ISO signature check is format validation, not provenance or authenticity.
- **M4: internal networking is not hostile-guest isolation.** Internal mode creates a host bridge IP and DHCP. Lack of forwarding/default route is useful but does not make host services unreachable from guests. Describe this honestly; define and validate allowed host-to-guest/guest-to-host flows before promising isolation. Avoid silently weakening host firewall policy.
- **M5: bounded work and errors.** Request bodies have size bounds, but the global mutation queue has no admission limit and inventory can fan out processes. Raw subprocess errors expose paths/details to clients. Add bounded queue/admission, explicit timeouts and structured user-facing errors with private logs. Add a restrictive CSP/frame-ancestors policy for the UI as defense in depth.
- **M6: package/release evidence incomplete.** package.json uses version ranges and a Node >=20 prerequisite; this review did not check advisories, lockfile integrity, license inventory, installer signing or reproducible builds. Require `npm ci`, advisory/license review and current supported Node/toolchain qualification before release. Launchers point at a mutable checkout; describe them as development launchers, not installed trusted packages.

## Existing defenses worth retaining

Loopback-only binding; exact Host checks; rejection of foreign Origin/cross-site requests; random session capability; argument-array subprocess invocation; XML escaping/ElementTree generation; UUID/name/size validation; bounded request bodies; app mutation queue; existing disk/network attachment refusal; no routine root execution; explicit UI destructive confirmations; private default registry directory creation. These are valuable but do not replace user authentication, durable ownership or complete deletion checks.

## Recommended next gate

Fix H1/H2 and define the supported deletion boundary for H3 before expanding multi-user usage. Add regression coverage for those fixes and recovery paths. Then run a bounded, authorized red-team exercise against a disposable profile and disposable guests, retaining exact manifests and cleanup evidence. No release/security qualification is claimed by this review.
