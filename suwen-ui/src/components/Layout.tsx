import { Link } from '@solidjs/meta';
import { useLocation } from '@solidjs/router';
import {
	createEffect,
	createMemo,
	For,
	isPending,
	onCleanup,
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

function Page(props: ParentProps) {
	const location = useLocation();
	const current = createMemo(() => ({ pathname: location.pathname, search: location.search }));
	let progress!: HTMLDivElement;
	let finishing: Animation | undefined;

	function hideProgress() {
		progress.hidden = true;
		if (finishing) {
			finishing.onfinish = null;
			finishing.cancel();
			finishing = undefined;
		}
	}

	onCleanup(() => finishing?.cancel());

	createEffect(
		() => isPending(current),
		(pending) => {
			if (pending) {
				// A fast navigation should neither show the bar nor interrupt a previous fade.
				const timer = window.setTimeout(() => {
					if (finishing) hideProgress();
					progress.hidden = false;
				}, 150);
				return () => window.clearTimeout(timer);
			}

			if (progress.hidden || finishing) return;
			if (reducedMotion()) return hideProgress();

			// Fill from the current width over 200ms, then fade for 300ms.
			finishing = progress.animate(
				[
					{ offset: 0.4, transform: 'scaleX(1)', opacity: 1, easing: 'ease-in-out' },
					{ transform: 'scaleX(1)', opacity: 0 }
				],
				{ duration: 500, fill: 'forwards' }
			);
			finishing.onfinish = hideProgress;
		},
		{ defer: true }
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
			<div class="mx-auto flex min-h-screen max-w-5xl flex-col">
				<Header />
				<main id="main" tabindex="-1" class="@container px-4 py-3 sm:px-8">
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
