import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./test/e2e',
 fullyParallel:false,
 timeout:90000,
 expect:{timeout:20000},
 reporter:'list',
 use:{baseURL:'http://127.0.0.1:3000',browserName:'chromium',headless:true},
 webServer:{command:'node server.js',url:'http://127.0.0.1:3000/api/health',reuseExistingServer:!process.env.CI,timeout:30000}
});
