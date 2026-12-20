import { defineConfig } from '@playwright/test';
export default defineConfig({
 testDir: './tests/e2e', workers: 1, use: { baseURL: 'http://127.0.0.1:1433', screenshot: 'only-on-failure' },
 webServer: { command: 'node node_modules/vite/bin/vite.js --port 1433', url: 'http://127.0.0.1:1433', reuseExistingServer: false },
});
