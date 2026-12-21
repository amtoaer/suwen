import { createContext, createMemo, createSignal } from 'solid-js';
import { request } from './api';
import type { IdentityInfo, Site } from './type';

export const SiteContext = createContext<ReturnType<typeof createSession> & { site: Site }>();

export function createSession() {
	const initial = createMemo(async () => {
		const me = await request<IdentityInfo>('/api/me', { timeout: 2500 }).catch(() => null);
		return { me, now: Date.now() };
	});
	const [me, setMe] = createSignal(() => initial().me);
	async function refreshIdentity() {
		// Rust only persists a new identity on the first like or comment.
		if (!me()?.id) {
			const current = await request<IdentityInfo>('/api/me').catch(() => null);
			if (current) setMe(current);
		}
	}
	// Reuse the SSR clock during hydration, including near a minute or day boundary.
	return { me, refreshIdentity, now: () => initial().now };
}
