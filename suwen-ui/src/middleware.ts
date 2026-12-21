import type { StartMiddleware } from '@solidjs/vite-plugin';

const middleware: StartMiddleware = async (event, next) => {
	// Keep the HttpOnly cookies outside the data Solid serializes for hydration.
	const cookies: string[] = [];
	event.locals.cookies = cookies;
	const response = await next();
	for (const cookie of cookies) response.headers.append('set-cookie', cookie);
	response.headers.set('cache-control', 'private, no-store');
	return response;
};

export default middleware;
