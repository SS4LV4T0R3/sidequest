import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4300';

export default defineConfig({
  testDir: './tests',
  workers: 1,
  use: { baseURL },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'mobile', use: devices['Pixel 7'] }
  ],
  webServer: {
    command: 'npm --prefix ../frontend run build && cd ../backend && node --import tsx ../e2e/server.ts',
    url: baseURL + '/api/health',
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NODE_ENV: 'test',
      DB_STORAGE: ':memory:',
      DATABASE_URL: '',
      TZ: 'Europe/Rome',
      CORS_ORIGIN: baseURL,
      PORT: '4300'
    }
  }
});
