# Accessibility Tester review — 2026-12-20

Role: local role-library v0.4.0 Accessibility Tester. Criteria: VYR-NFR-007, T-NFR-007-01/02, VYR-FR-031; applicable WCAG2.2 AA scenarios. This is a limited Linux web-manager review, not conformance certification.

Build: active local alpha/platform-network HEAD `5389b8ba7381754540424e2833b9f201b3f61594f5db037b1a361597521c43fa` plus pending continuation. [Source and built JS hashes](accessibility-audit/build-hashes.json) identify tested content; this is not merged main or the licensing PR's runtime. Node22.24.0, Playwright Chromium161.0.8219.4 headless, Zorin/GNOME Shell46.0. Ordinary-user service on127.0.0.1:1447 with separate temporary XDG_STATE_HOME. Real APIs, no mocks; observed mutation request list empty. No guest, storage or network creation/deletion/power operations performed.

## Findings tracked

- [#27 — Reflow](https://github.com/CodeDriveRepeat/Veyra/issues/27): Settings at320 CSS pixels has360px document/main width. Non-tabular UI requires horizontal panning; root body min-width360px. Expected non-exempt UI to reflow at320. [W3C1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html). Viewport equivalence tested; physical browser400% zoom and magnifier not exercised.
- [#28 — Theme keyboard focus](https://github.com/CodeDriveRepeat/Veyra/issues/28): focus Choose theme, Enter, Tab to Dark, Enter; focused option unmounts and activeElement becomes BODY. Next Tab focuses Create a VM rather than the trigger. Escape also leaves popup open. Restore predictable focus after selection; support Escape dismissal. [Focus-order scenario2.4.3](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html); Escape alone is not asserted as a WCAG failure. No screen-reader announcement claim made.

Both issues include reproduction, environment, impact and retest acceptance. Existing issue titles were checked; #5/#8 are umbrella UX/QA workstreams, not duplicate defect reports. No findings closed and no production UI fixes made.

## Exercised results

Keyboard Enter activated resource navigation across Virtual Machines, Virtual Networks, Subnets, Disks, Images and Settings. Navigation retains focus on selected button; inspected inputs/selects have native labels or aria-labels. Search machine focus has a computed2px outline with2px offset. This checks computed focus styling, not every visual contrast or obstruction scenario.

Sampled text/control contrast using actual computed foreground and first nontransparent ancestor background in dark, light and high-contrast themes; 21 opaque samples per theme; minimum ratios dark 4.599:1, light 5.195:1 and high contrast 4.946:1. [Calculated ratios](accessibility-audit/contrast-ratios.json) use WCAG relative luminance; a black/white 21:1 self-check passed. No sampled ratio was below 4.5:1. Disabled controls, gradients, overlays, hover states, placeholder text and every possible resource row were not comprehensively measured. This is not an axe audit or a complete contrast pass.

Virtual Machines has no h1 and navigation retains focus without a dedicated page-change live region; recorded as an observation for UX review, not an independently established WCAG failure. Error/status elements are present in source (`role=status` / `role=alert`), but live operation error announcements and confirmation dialogs were not triggered because actual state mutations were excluded.

## Assistive technology and remaining gaps

A bounded real Orca46.1 follow-up was performed. The initial desktop-bus attempt failed because its configured AT-SPI socket did not exist. A separate `dbus-run-session` with `GSETTINGS_BACKEND=memory`, disposable `--user-prefs`, and installed headed Chromium160.0.8195.19 successfully launched Orca and received actual AT-SPI events from the real manager. Keyboard steps exercised Choose theme → Enter → Tab to Dark → Enter. Orca debug recorded Speech Dispatcher requests for “Screen reader on.” and “expanded”, plus theme-button/document focus events. This is a real Orca processing/requested-speech test, not simulated announcements; audible synthesis and braille were not verified. Other focus events reported that the browser frame lacked active state, so reliable full desktop narration remains unqualified. No persistent user Orca or desktop configuration was changed, no existing screen reader was replaced, and only audit-owned Orca/browser/service processes were stopped. [Sanitized native evidence](accessibility-audit/orca-session.json), [rerun probe](accessibility-audit/orca-headed.mjs); raw logs remain under ignored workspace outputs. NVDA/JAWS/VoiceOver, Windows/macOS native integration, modal confirmation flows, lifecycle/provisioning workflows and destructive-operation errors remain untested. These require a prepared AT session and disposable resources.

## Evidence and rerun

[probe.mjs](accessibility-audit/probe.mjs), [results.json](accessibility-audit/results.json), [theme-focus.mjs](accessibility-audit/theme-focus.mjs), [theme-focus.json](accessibility-audit/theme-focus.json), [contrast.mjs](accessibility-audit/contrast.mjs), [contrast.json](accessibility-audit/contrast.json). JSON omits host VM/resource names and paths. These probes are diagnostic evidence, not regression tests that assert the current defects are correct.

Build the manager with Node22 and `npm run build` from apps/desktop. Start a separate service as the ordinary user with `VEYRA_PORT=1447 XDG_STATE_HOME=<empty disposable directory> node scripts/serve.mjs`; stop only that process afterward. From repository root run `node docs/research/v0.2/accessibility-audit/probe.mjs`, then the two other probes. Installed Playwright Chromium is required; loopback/browser process permission may be necessary. Probes write adjacent JSON; inspect with the issue steps. Do not run resource mutations against unrelated guests.

Retest #27/#28 after their fixes using the original steps, then rerun keyboard and reflow regressions. Release/supply-chain handoff: open accessibility defects and missing native AT acceptance are not release qualification.

Native Orca rerun (after starting the separate real service): `dbus-run-session -- env GSETTINGS_BACKEND=memory NO_AT_BRIDGE=0 node docs/research/v0.2/accessibility-audit/orca-headed.mjs`. It requires DISPLAY access and an installed headed Chromium. Set `VEYRA_AUDIT_CHROMIUM` to its executable if Playwright's default is unavailable; this run used cached Chromium revision 1259, browser 160.0.8195.19. Record the actual version on each rerun. The script creates disposable preferences/raw logs under a new temporary directory and prints the log location. Do not publish raw logs without review.
