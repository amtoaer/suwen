import solid from '@solidjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const backend = process.env.ORIGIN || 'http://localhost:4545';

export default defineConfig({
	plugins: [
		solid({
			compiler: 'native',
			ssr: true,
			start: { renderMode: 'async', middleware: './src/middleware.ts', nodeServer: true }
		}),
		tailwindcss()
	],
	publicDir: 'static',
	// The runtime image only contains Bun and the build output.
	ssr: { noExternal: true },
	server: {
		port: 5545,
		strictPort: true,
		proxy: { '^/(api/|uploads/|feed$|sitemap\\.xml$)': backend }
	}
});
