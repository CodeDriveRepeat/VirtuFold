# Documentation and GitHub Pages maintenance

The public site is served from the repository's **gh-pages** branch. Application code, Markdown guides and reproducible capture tooling live on **main**. Updating only main's README does not update the landing page.

## Refresh the illustrated guides

1. Check the current main revision and the latest published release/tag. Compare actual code and release-tagged source before describing a feature as shipped. Keep beta, backend and platform limits beside the relevant workflow.
2. In `apps/desktop`, run `npm ci`, `npx playwright install chromium`, `npm run build`, then `node tests/capture-user-guides.mjs`.
3. Review every generated image. The capture uses a light English UI with synthetic API responses; no guest is booted. It also updates the existing OpenTofu/VLAN guide image paths and writes provenance under `docs/user/images/workflows/capture.json`.
4. Run `node --test tests/user-guides.test.mjs`. Check local image/Markdown links and the newly added guides. Do not describe this capture as native qualification.
5. Commit guide text, screenshots and the capture script/report together. A source revision in the report is the base checkout; source-file hashes identify the rendered code and any uncommitted capture-script changes.

## Refresh the landing page

Fetch `gh-pages` and use a separate worktree so its static assets cannot replace the source checkout. Preserve concurrent branch changes; never force-push the deployment branch.

The current site uses these workflow images from `docs/user/images/workflows/`:

- `vm-overview.png`
- `create-review.png`
- `backup-verified.png`
- `opentofu-plan.png`
- `vlan-management.png`
- `clone-review.png`
- `snapshots-list.png`

Copy reviewed images to `assets/` and record the selected digests in `assets/capture.json`. Update image dimensions from the actual PNGs. Cropped card previews must still link to the full image.

Update static download fallbacks in `index.html` to real published asset URLs. `site.js` refreshes each platform independently from the published release feed, including prereleases; preserve working no-JavaScript/rate-limit fallbacks. Keep an explicit guide baseline rather than implying every future release matches today's screenshots.

Serve the static worktree locally and check desktop, 390-pixel and 320-pixel layouts, keyboard anchors, image loads, download refresh and API-failure fallback. Review screenshots before deploying. Commit and push the reviewed site change to `gh-pages` only when publication is authorized, then verify the Pages deployment and live content. Source documentation changes should follow the repository's PR process.

Do not regenerate historical release assets or replace release-tagged guides when updating main and the live site.
