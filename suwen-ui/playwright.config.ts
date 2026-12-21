import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: './tests',
	workers: 1,
	use: { baseURL: 'http://127.0.0.1:14545', viewport: { width: 1440, height: 900 } },
	webServer: {
		command: 'bun tests/serve.ts',
		url: 'http://127.0.0.1:14545/',
		gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 }
	}
});
