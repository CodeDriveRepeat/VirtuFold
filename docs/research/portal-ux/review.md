# Portal UI and workflow review

The requested UX Engineer reviewed the existing source and then the implemented
screens. This increment uses the existing resource blades, API contracts, theme
tokens and icons. It remains a local workstation manager.

## Changes

- Portal workspace header, resource summary cards using actual inventory, readable
  resource tables, shared surfaces and direct Create/Import dashboard actions.
  Opening a VM from the overview retains its identity; Compute navigation returns
  to the inventory rather than reopening an old blade.
- Import uses the shared resource page with Source, Destination and Review steps.
  Input survives step changes. Definition-supplied settings are explained and their
  ignored controls are hidden/disabled. The review retains shutdown confirmation.
- Active imports stay visible, with indeterminate progress rather than invented
  percentages. Navigation cannot hide a running import. Both shell and blade
  navigation confirm discarding an unsaved setup; browser unload is also guarded.
- Snapshot table, distinct loading/empty/error states, last-known/unavailable
  counts on errors, completion feedback, retained restore/delete confirmations,
  and stable keyboard focus after mutation. Technical limits remain in help.
- Keyboard skip link, heading focus and correction-message focus. Mobile form
  actions keep usable widths. Dark, light and high-contrast themes share layout.

## Verification

- Build and existing unit suite executed. Full browser suite executed, followed by
  focused checks after refinements to validation and keyboard navigation.
- Added browser coverage for dashboard intent, retained step values, definition
  review, active-operation guards, discard confirmation, failure recovery, snapshot
  loading/counts/focus, keyboard skip navigation, and 320px reflow in all themes.
- Rendered and inspected synthetic desktop overview/import/review/snapshot screens
  and mobile snapshots in dark, light and high contrast. The review identified and
  corrected a cramped mobile action, misleading failed-read count, inconsistent
  discard navigation and focus loss after deletion.
- Browser scenarios use synthetic data and mocked API responses. This UI pass does
  not establish real guest migration, snapshot restore, native installer or
  screen-reader acceptance. Existing runtime qualification limits still apply.

## Google Cloud / Azure hybrid refinement

The subsequent owner request uses Google Cloud's dashboard spacing and separate
cards with Azure's existing resource blades and command bars. Independent topology
and inventory cards, blue icon tiles and calmer light-theme surfaces provide that
blend without adding simulated cloud accounts, billing, health or utilization.
Reference material: [Google Cloud Console](https://docs.cloud.google.com/compute/docs/console)
and [Azure portal anatomy](https://learn.microsoft.com/en-us/azure/azure-portal/azure-portal-overview).
