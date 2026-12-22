import { Link } from '@solidjs/meta';
import { useLocation, useRouteMatches } from '@solidjs/router';
import {
	createEffect,
	createMemo,
	For,
	isPending,
	onCleanup,
	onSettled,
	Show,
	untrack,
	useContext,
	type ParentProps
} from 'solid-js';
import { load, request } from '../lib/api';
import { SiteContext, createSession } from '../lib/site';
import type { Site } from '../lib/type';
import { Avatar, ResultView } from './Common';
import Icon from './Icon';

const repository = 'https://github.com/amtoaer/suwen';

function SocialLinks() {
	const { site } = useContext(SiteContext);
	return (
		<div class="flex flex-wrap items-center gap-2 sm:gap-3">
			<For each={site.relatedLinks}>
				{(link) => (
					<a
						href={link.url}
						target="_blank"
						rel="noopener noreferrer"
						class="icon-link"
						aria-label={link.name}
						title={link.name}
					>
						<img src={link.icon} alt="" class="size-4" />
					</a>
				)}
			</For>
		</div>
	);
}

function Header() {
	const { site, me } = useContext(SiteContext);
	const location = useLocation();
	return (
		<>
			<Link rel="icon" href={site.avatarUrl || '/favicon.svg'} />
			<header class="flex items-start justify-between gap-2 px-4 pt-10 pb-8 sm:px-8 sm:pb-10">
				<div class="flex min-w-0 items-start gap-4 sm:gap-6">
					<a href="/" aria-label="首页" class="rounded-full">
						<Avatar
							name={site.displayName}
							src={site.avatarUrl}
							class="size-20 border-3 border-white shadow-lg sm:size-30 sm:border-4"
						/>
					</a>
					<div class="min-w-0">
						<h1 class="text-xl font-bold text-gray-900 sm:text-2xl">{site.siteName}</h1>
						<p class="mt-2 mb-3 text-sm text-gray-600 sm:mb-5 sm:text-base">{site.intro}</p>
						<SocialLinks />
					</div>
				</div>
				<a
					class="icon-link tooltip mt-1 sm:mr-3"
					aria-label="RSS"
					data-tip="RSS 订阅"
					target="_blank"
					rel="noopener"
					href="/feed"
				>
					<Icon name="rss" />
				</a>
			</header>
			<nav aria-label="站点导航" class="flex items-center justify-between gap-4 px-4 py-4 sm:px-8">
				<div class="no-scrollbar flex gap-6 overflow-x-auto sm:gap-8">
					<For each={site.tabs}>
						{(tab) => (
							<a
								href={tab.url}
								aria-current={location.pathname === tab.url ? 'page' : undefined}
								class="site-tab"
							>
								{tab.name}
							</a>
						)}
					</For>
				</div>
				<div class="-mr-2 flex shrink-0 items-center gap-2 text-gray-500">
					<Icon name="bell" class="size-5" />
					<Icon name="circlePlus" class="hidden size-5 sm:block" />
					<div class="ml-1 h-6 w-0.5 rounded-full bg-gray-200" />
					<div class="flex items-center px-2 py-1 text-gray-600">
						<Avatar name={me()?.displayName || '访客'} src={me()?.avatarUrl} class="size-7" />
						<span class="ml-2 hidden max-w-48 truncate text-sm font-medium sm:block">
							{me()?.displayName || '访客'}
						</span>
						<Icon name="chevronDown" class="ml-1 size-4" />
					</div>
				</div>
			</nav>
		</>
	);
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const supportsCrossfade = () => typeof document.startViewTransition === 'function';

function createPageLocation() {
	const location = useLocation();
	const matches = useRouteMatches();

	return createMemo<{ pathname: string; search: string }>((previous) => {
		const { pathname, search } = location;
		if (previous?.pathname === pathname && previous.search === search) return previous;
		const next = { pathname, search };
		if (import.meta.env.SSR || !previous || !supportsCrossfade() || reducedMotion()) {
			return next;
		}

		// Wait for the route's cached queries and lazy module before freezing the old viewport.
		const { route, params } = matches().at(-1)!;
		const { component } = route;
		const data = untrack(() => route.preload?.({ params, location, intent: 'navigate' }));
		const code =
			component && 'preload' in component && typeof component.preload === 'function'
				? component.preload()
				: undefined;

		// The template reads this memo, holding Solid's commit until the old snapshot is taken.
		// The browser can capture the new viewport once the router has also reset the scroll.
		let cancelled = false;
		let view: ViewTransition | undefined;
		const updated = new Promise<void>((resolve) => {
			onSettled(resolve);
			onCleanup(() => {
				cancelled = true;
				view?.skipTransition();
				resolve();
			});
		});
		return Promise.all([data, code]).then(() => {
			if (cancelled) return next;
			return new Promise<typeof next>((resolve) => {
				view = document.startViewTransition(() => {
					resolve(next);
					return updated;
				});
			});
		});
	});
}

function Page(props: ParentProps) {
	const current = createPageLocation();
	let progress!: HTMLDivElement;
	let main!: HTMLElement;

	// Preloaded pages can commit without a pending frame. Ignore hydration and hash-only jumps.
	createEffect(
		() => (isPending(current) ? null : current()),
		(page, previous) => {
			if (previous === undefined) return;
			const reduced = reducedMotion();
			progress.hidden = reduced && page !== null;
			if (page === null || reduced) return;

			const enter = main.animate(
				[
					{ opacity: supportsCrossfade() ? 1 : 0.35, transform: 'translateY(6px)' },
					{ opacity: 1, transform: 'none' }
				],
				{ duration: 240, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }
			);
			// Start from the current CSS loading animation, even on slow requests.
			const finish = progress.animate(
				[
					{ offset: 0.7, transform: 'scaleX(1)', opacity: 1 },
					{ transform: 'scaleX(1)', opacity: 0 }
				],
				{ duration: 380, easing: 'ease-out' }
			);
			finish.onfinish = () => {
				progress.hidden = true;
			};
			return () => {
				enter.cancel();
				finish.onfinish = null;
				finish.cancel();
			};
		}
	);

	return (
		<>
			<div
				ref={(el) => {
					progress = el;
				}}
				hidden
				class="progress"
				role="progressbar"
				aria-label="加载中"
			/>
			<main
				ref={(el) => {
					main = el;
				}}
				class="px-4 py-3 sm:px-8"
			>
				<Show when={current().pathname === '/'}>
					<div class="mt-1 mb-7 rounded-md bg-red-50 px-4 py-4 text-sm sm:px-8">
						该博客系统正在开发中，开发进度见{' '}
						<a href={repository} class="text-red-500 hover:underline">
							GitHub
						</a>
						。
					</div>
				</Show>
				{props.children}
			</main>
		</>
	);
}

function Footer() {
	const { site } = useContext(SiteContext);
	return (
		<footer class="mt-auto flex flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:px-8">
			<div class="text-sm text-gray-600 sm:flex-1">
				© {site.displayName}　•　由{' '}
				<a href={repository} class="hover:underline">
					SuWen
				</a>{' '}
				提供支持
			</div>
			<SocialLinks />
			<div class="flex sm:flex-1 sm:justify-end">
				<span class="icon-link">
					<Icon name="languages" />
				</span>
			</div>
		</footer>
	);
}

export default function Layout(props: ParentProps) {
	const site = createMemo(() => load(request<Site>('/api/site')));
	const session = createSession();

	return (
		<ResultView result={site()}>
			{(data) => (
				<SiteContext value={{ site: data, ...session }}>
					<div class="mx-auto flex min-h-screen max-w-5xl flex-col">
						<Header />
						<Page>{props.children}</Page>
						<Footer />
					</div>
				</SiteContext>
			)}
		</ResultView>
	);
}
