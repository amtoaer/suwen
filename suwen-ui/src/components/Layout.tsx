import { Link } from '@solidjs/meta';
import { useLocation } from '@solidjs/router';
import {
	createEffect,
	createMemo,
	For,
	isPending,
	onSettled,
	Show,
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
	const viewerName = () => me()?.displayName || '访客';
	const location = useLocation();
	const home = () => location.pathname === '/';
	function currentTab(url: string) {
		if (location.pathname === url) return 'page';
		if (url !== '/' && location.pathname.startsWith(url + '/')) return 'location';
	}
	return (
		<>
			<Link rel="icon" href={site.avatarUrl || '/favicon.svg'} />
			<a
				href={home() ? '#posts' : '#main'}
				target="_self"
				class="sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:not-sr-only focus:rounded-md focus:bg-white focus:px-4 focus:py-2"
			>
				{home() ? '跳到文章' : '跳到正文'}
			</a>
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
						<Show when={home()} fallback={<p class="site-name">{site.siteName}</p>}>
							<h1 class="site-name">{site.siteName}</h1>
						</Show>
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
							<a href={tab.url} aria-current={currentTab(tab.url)} class="site-tab">
								{tab.name}
							</a>
						)}
					</For>
				</div>
				<div class="-mr-2 flex shrink-0 items-center gap-2 text-gray-500">
					<button type="button" aria-label="通知" class="flex" disabled>
						<Icon name="bell" class="size-5" />
					</button>
					<span class="ml-1 h-6 w-0.5 rounded-full bg-gray-200" />
					<span class="flex items-center px-2 py-1 text-gray-600">
						<span aria-hidden="true">
							<Avatar name={viewerName()} src={me()?.avatarUrl} class="size-7" />
						</span>
						<span class="ml-2 max-w-48 truncate text-sm font-medium max-sm:sr-only">
							{viewerName()}
						</span>
						<Icon name="chevronDown" class="ml-1 size-4" />
					</span>
				</div>
			</nav>
		</>
	);
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function animatePage(layout: HTMLElement, main: HTMLElement, from: number) {
	// Leave restored history positions and links into the middle of a page alone.
	if (window.scrollY !== 0) return;

	const headerHeight = main.offsetTop;
	const headerVisible = from < headerHeight;
	const duration = 300;
	const easing = 'cubic-bezier(0.25, 0.5, 0.25, 1)';

	// Once the navigation has left the viewport, the whole page enters as one.
	const enter = (headerVisible ? main : layout).animate(
		[
			{ opacity: 0.35, transform: 'translateY(8px)' },
			{ opacity: 1, transform: 'none' }
		],
		{ duration, easing }
	);
	// A partially visible header starts exactly where it was before the scroll reset.
	const restore =
		headerVisible && from > 0
			? layout.animate(
					{ transform: [`translateY(-${from}px)`, 'none'] },
					{ duration: 100 + duration * Math.sqrt(from / headerHeight), easing }
				)
			: undefined;
	return () => {
		enter.cancel();
		restore?.cancel();
	};
}

function Page(props: ParentProps) {
	const location = useLocation();
	const current = createMemo(() => ({ pathname: location.pathname, search: location.search }));
	let progress!: HTMLDivElement;
	let layout!: HTMLDivElement;
	let main!: HTMLElement;
	let lastScroll = 0;
	let lastPath = location.pathname;

	// Keep tracking the visible page while the next route is pending. The router
	// restores scroll during commit, before the browser dispatches its scroll event.
	onSettled(() => {
		function rememberScroll() {
			lastScroll = window.scrollY;
		}
		rememberScroll();
		window.addEventListener('scroll', rememberScroll, { passive: true });
		return () => window.removeEventListener('scroll', rememberScroll);
	});

	// Preloaded pages can commit without a pending frame. Ignore hydration and hash-only jumps.
	createEffect(
		() => (isPending(current) ? null : current()),
		(page, previous) => {
			if (previous === undefined) return;
			const reduced = reducedMotion();
			progress.hidden = reduced && page !== null;
			if (page === null) return;
			const changedPage = page.pathname !== lastPath;
			lastPath = page.pathname;
			if (reduced) return;

			// Sorting in place keeps both the controls and the header still.
			const cancelEntry = changedPage ? animatePage(layout, main, lastScroll) : undefined;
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
				cancelEntry?.();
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
			<div
				ref={(el) => {
					layout = el;
				}}
				class="mx-auto flex min-h-screen max-w-5xl flex-col"
			>
				<Header />
				<main
					id="main"
					tabindex="-1"
					ref={(el) => {
						main = el;
					}}
					class="@container px-4 py-3 sm:px-8"
				>
					{props.children}
				</main>
				<Footer />
			</div>
		</>
	);
}

function Footer() {
	const { site } = useContext(SiteContext);
	return (
		<footer class="mt-auto flex flex-col gap-4 px-4 py-6 sm:flex-row sm:flex-wrap sm:items-center sm:px-8">
			<div class="text-sm text-gray-600 sm:flex-1">
				© {site.displayName}　•　由{' '}
				<a href={repository} class="hover:underline">
					SuWen
				</a>{' '}
				提供支持
			</div>
			<SocialLinks />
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
					<Page>{props.children}</Page>
				</SiteContext>
			)}
		</ResultView>
	);
}
