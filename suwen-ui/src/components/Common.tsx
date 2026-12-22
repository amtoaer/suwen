import { Title, Meta } from '@solidjs/meta';
import { httpStatus, type JSX } from '@solidjs/web';
import { createSignal, onSettled, Show, useContext } from 'solid-js';
import { SiteContext } from '../lib/site';
import type { Result } from '../lib/api';
import Icon from './Icon';

export function PageHead(props: { title?: string; description?: string | null }) {
	const { site } = useContext(SiteContext);
	return (
		<>
			<Title>{props.title ? `${props.title} - ${site.siteName}` : site.siteName}</Title>
			<Meta name="description" content={props.description || site.intro} />
		</>
	);
}

export function ErrorPage(props: { status: number }) {
	httpStatus(props.status);
	const errors: Record<number, [string, string]> = {
		403: ['禁止访问', '抱歉，您没有权限访问此页面'],
		404: ['页面未找到', '抱歉，您访问的页面不存在或已被移除'],
		500: ['服务器错误', '服务器遇到了一些问题，请稍后再试'],
		503: ['服务不可用', '服务暂时不可用，请稍后再试']
	};
	const message = () => errors[props.status] ?? ['出错了', '发生了一些意外错误'];
	return (
		<section class="flex flex-col items-center gap-2 px-4 py-8 text-center">
			<Title>
				{props.status} - {message()[0]}
			</Title>
			<Icon name="triangleAlert" class="size-12 text-red-500" />
			<h1 class="text-4xl font-bold text-gray-900">{props.status}</h1>
			<h2 class="text-lg font-medium text-gray-700">{message()[0]}</h2>
			<p class="text-sm text-gray-500">{message()[1]}</p>
			<a href="/" class="mt-4 text-sm text-red-500 hover:underline">
				返回首页
			</a>
		</section>
	);
}

export function ResultView<T extends object>(props: {
	result: Result<T>;
	children: (data: T) => JSX.Element;
}) {
	return (
		<Show
			when={props.result.data}
			keyed
			fallback={<ErrorPage status={props.result.status ?? 500} />}
		>
			{props.children}
		</Show>
	);
}

function imageFailed(image: HTMLImageElement | undefined) {
	// Browsers can fire a transient error while Solid stages the next page off-document.
	return image?.isConnected && image.complete && !image.naturalWidth;
}

export function Avatar(props: { name: string; src?: string; class: string }) {
	const [failed, setFailed] = createSignal('');
	let image: HTMLImageElement | undefined;
	function checkImage() {
		if (imageFailed(image)) setFailed(props.src || '');
	}
	onSettled(checkImage);
	return (
		<span
			class={[
				'relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-gray-600',
				props.class
			]}
			title={props.name}
		>
			{Array.from(props.name)[0]}
			<Show when={props.src && failed() !== props.src}>
				<img
					ref={(el) => {
						image = el;
					}}
					class="absolute inset-0 size-full object-cover"
					src={props.src}
					alt=""
					onError={checkImage}
				/>
			</Show>
		</span>
	);
}

export function TagLink(props: { tag: string; hash?: boolean }) {
	return (
		<a
			href={`/tags/${encodeURIComponent(props.tag)}`}
			class="relative inline-block max-w-full truncate rounded-md border border-transparent bg-secondary/50 px-2 py-0.5 text-xs font-medium text-secondary-foreground no-underline hover:bg-secondary"
		>
			{props.hash ? '#' : ''}
			{props.tag}
		</a>
	);
}

function relativeDate(date: string, now: number) {
	const seconds = Math.floor((now - Date.parse(date)) / 1000);
	for (const [size, name] of [
		[31536000, '年'],
		[2592000, '个月'],
		[86400, '天'],
		[3600, '小时'],
		[60, '分钟']
	] as const) {
		if (seconds >= size) return `${Math.floor(seconds / size)} ${name}前`;
	}
	return '刚刚';
}

export function DateLabel(props: { date: string; relative?: boolean }) {
	const session = useContext(SiteContext);
	// Preserve the calendar date in the server's RFC 3339 offset.
	const full = () => props.date.slice(0, 10).replace(/-0?/g, '/');
	return (
		<time datetime={props.date} title={full()}>
			{props.relative ? relativeDate(props.date, session.now()) : full()}
		</time>
	);
}

export function Cover(props: {
	image?: string;
	title: string;
	size: 'thumb' | 'card' | 'full';
	lazy?: boolean;
	priority?: boolean;
}) {
	const [failed, setFailed] = createSignal('');
	let element: HTMLImageElement | undefined;
	const src = () => {
		const image = props.image;
		if (!image || props.size === 'full' || !image.startsWith('https://') || failed()) return image;
		const origin = import.meta.env.VITE_IMAGE_CDN ?? 'https://amto.cc';
		if (!origin) return image;
		const size = props.size === 'thumb' ? 'width=100,height=100' : 'width=500,height=300';
		return `${origin}/cdn-cgi/image/${size},fit=cover/${image}`;
	};
	function checkImage() {
		if (imageFailed(element)) setFailed(src() || '');
	}
	// An SSR image can fail before hydration attaches its error handler.
	onSettled(checkImage);
	return (
		<Show
			when={props.image && failed() !== props.image}
			fallback={
				<span class="flex size-full items-center justify-center bg-gray-100 text-gray-400">
					<Icon name="bookImage" class="size-6" />
				</span>
			}
		>
			<img
				ref={(el) => {
					element = el;
				}}
				src={src()}
				alt={props.title}
				class={[
					'size-full',
					props.size === 'full'
						? 'object-contain'
						: 'object-cover motion-safe:sm:transition-transform motion-safe:sm:duration-400 motion-safe:sm:group-hover:scale-105'
				]}
				loading={props.lazy ? 'lazy' : 'eager'}
				fetchpriority={props.priority ? 'high' : 'auto'}
				onError={checkImage}
			/>
		</Show>
	);
}
