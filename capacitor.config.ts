import type { CapacitorConfig } from '@capacitor/cli';

// Set TANDEM_SERVER_URL when syncing/building to load the web app directly from
// your deployed HTTPS backend (same-origin cookies + SSE work out of the box):
//   TANDEM_SERVER_URL=https://your-tandem.example.com npx cap sync
const serverUrl = process.env.TANDEM_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: 'com.tandem.app',
  appName: 'Tandem',
  webDir: 'dist',
  backgroundColor: '#080B0A',
  android: {
    backgroundColor: '#080B0A',
  },
  ...(serverUrl
    ? {
        server: {
          url: serverUrl,
        },
      }
    : {}),
};

export default config;
