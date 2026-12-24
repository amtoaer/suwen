import { createContext, createMemo, createSignal } from 'solid-js';
import { ApiError, request } from './api';
import type { IdentityInfo, Site } from './type';

export const SiteContext = createContext<ReturnType<typeof createSession> & { site: Site }>();

export function createSession() {
	const initial = createMemo(async () => {
		const me = await request<IdentityInfo>('/api/me', { timeout: 2500 }).catch(() => null);
		return { me, now: Date.now() };
	});
	const [me, setMe] = createSignal(() => initial().me);
	let pending: Promise<IdentityInfo | null> | undefined;
	function loadIdentity() {
		// A simultaneous like and comment must share the same new visitor cookie.
		pending ??= request<IdentityInfo>('/api/me')
			.then((current) => {
				setMe(current);
				return current;
			})
			.catch(() => null)
			.finally(() => {
				pending = undefined;
			});
		return pending;
	}
	async function refreshIdentity() {
		// Rust only persists a new identity on the first like or comment.
		if (!me()?.id) await loadIdentity();
	}
	async function postInteraction(path: `/api/${string}`, json: unknown) {
		const send = () => request<number>(path, { method: 'POST', json });
		try {
			return await send();
		} catch (error) {
			// Only a missing session (401) guarantees the write never happened.
			if (!(error instanceof ApiError) || error.status !== 401) throw error;
			if (!(await loadIdentity())) throw error;
			return send();
		}
	}
	// Reuse the SSR clock during hydration, including near a minute or day boundary.
	return { me, refreshIdentity, postInteraction, now: () => initial().now };
}
