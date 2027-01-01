// The release feed includes betas, which GitHub's /releases/latest endpoint can omit.
const repository = 'https://github.com/CodeDriveRepeat/VirtuFold';
const installers = {
  windows: /^VirtuFold-.+-Windows-x64\.exe$/i,
  linux: /^virtufold_.+_amd64\.deb$/i,
  intel: /^VirtuFold-.+-macOS-x86_64\.pkg$/i,
  arm: /^VirtuFold-.+-macOS-arm64\.pkg$/i,
};

async function refreshDownloads() {
  const response = await fetch('https://api.github.com/repos/CodeDriveRepeat/VirtuFold/releases?per_page=100', {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return;
  const releases = (await response.json())
    .filter(release => !release.draft && release.published_at)
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  for (const link of document.querySelectorAll('[data-os]')) {
    for (const release of releases) {
      const asset = release.assets.find(file => file.state === 'uploaded' && file.size > 0
        && installers[link.dataset.os].test(file.name)
        && file.browser_download_url.startsWith(repository + '/releases/download/'));
      if (!asset) continue;
      link.href = asset.browser_download_url;
      link.nextElementSibling.textContent = release.tag_name;
      break;
    }
  }
}
// The rendered links remain usable offline, without scripts, or during API rate limiting.
refreshDownloads().catch(() => {});
