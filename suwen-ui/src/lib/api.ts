import { getRequestEvent } from '@solidjs/web';
import type { ApiResponse } from './type';

export class ApiError extends Error {
	constructor(readonly status: number) {
		super(`API error ${status}`);
	}
}

type Options = {
	method?: 'POST' | 'DELETE';
	json?: unknown;
	timeout?: number;
	personalized?: boolean;
};

export async function request<T>(path: `/api/${string}`, options: Options = {}): Promise<T> {
	// A cookie triggers an identity lookup in Axum even for public resources.
	const personalized = options.method !== undefined || options.personalized || path === '/api/me';
	const event = import.meta.env.SSR && personalized ? getRequestEvent() : undefined;
	const headers = new Headers();
	const cookie = event?.request.headers.get('cookie');
	if (cookie) headers.set('cookie', cookie);
	if (options.json !== undefined) headers.set('content-type', 'application/json');

	// Use the configured backend, never the incoming Host, for credentialed SSR requests.
	const url = import.meta.env.SSR ? (process.env.ORIGIN || 'http://localhost:4545') + path : path;
	const response = await fetch(url, {
		method: options.method ?? 'GET',
		body: JSON.stringify(options.json),
		headers,
		credentials: personalized ? 'same-origin' : 'omit',
		redirect: 'error',
		signal: AbortSignal.timeout(options.timeout ?? 10000)
	});
	if (event && path === '/api/me') {
		event.locals.cookies.push(...response.headers.getSetCookie());
	}
	if (!response.ok) throw new ApiError(response.status);
	const result: ApiResponse<T> = await response.json();
	if (result.statusCode >= 400 || result.data === undefined) {
		throw new ApiError(result.statusCode >= 400 ? result.statusCode : 502);
	}
	return result.data;
}

// A serializable result keeps HTTP status codes intact across hydration.
export type Result<T> = { data: T; status?: never } | { status: number; data?: never };

export async function load<T>(promise: Promise<T>): Promise<Result<T>> {
	try {
		return { data: await promise };
	} catch (error) {
		return { status: error instanceof ApiError ? error.status : 503 };
	}
}
