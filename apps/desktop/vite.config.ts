import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], build: {target: 'es2022'}, optimizeDeps: {esbuildOptions: {target: 'es2022'}}, clearScreen: false, server: {
 host: '127.0.0.1', strictPort: true, port: 1420,
 // Guest disks and exclusively locked TPM state are not frontend sources.
 watch: {ignored:['**/test-evidence/**','**/installers/**']},
 fs: {deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/test-evidence/**','**/installers/**']},
} });
