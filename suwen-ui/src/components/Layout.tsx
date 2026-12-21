import { Link } from '@solidjs/meta';
import { useIsRouting, useLocation } from '@solidjs/router';
import { createMemo, For, Show, useContext, type ParentProps } from 'solid-js';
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
								class={[
									'inline-flex h-10 shrink-0 items-center border-b-2 text-sm font-medium transition-colors',
									location.pathname === tab.url
										? 'border-red-500 text-red-500'
										: 'border-transparent text-gray-600 hover:text-gray-900'
								]}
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
			<Show when={location.pathname === '/'}>
				<div class="px-4 py-4 sm:px-8">
					<div class="rounded-md bg-red-50 px-4 py-4 text-sm sm:px-8">
						该博客系统正在开发中，开发进度见{' '}
						<a href={repository} class="text-red-500 hover:underline">
							GitHub
						</a>
						。
					</div>
				</div>
			</Show>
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
	const routing = useIsRouting();

	return (
		<ResultView result={site()}>
			{(data) => (
				<SiteContext value={{ site: data, ...session }}>
					<Show when={routing()}>
						<div class="progress" role="progressbar" aria-label="加载中" />
					</Show>
					<div class="mx-auto flex min-h-screen max-w-5xl flex-col">
						<Header />
						<main class="px-4 py-3 sm:px-8">{props.children}</main>
						<Footer />
					</div>
				</SiteContext>
			)}
		</ResultView>
	);
}
