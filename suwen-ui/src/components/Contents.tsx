import { Portal } from '@solidjs/web';
import { createEffect, createSignal, For, onSettled, Show } from 'solid-js';
import type { TocItem } from '../lib/type';
import Icon from './Icon';

export default function Contents(props: { headings: TocItem[] }) {
	const [active, setActive] = createSignal('');
	const [mobile, setMobile] = createSignal(false);
	let compact!: HTMLDetailsElement;
	let sidebar!: HTMLElement;

	function revealCurrent() {
		const link = sidebar.querySelector('[aria-current]');
		if (!link || !sidebar.clientHeight) return;
		const row = link.getBoundingClientRect();
		const box = sidebar.getBoundingClientRect();
		// Scroll only the outline. scrollIntoView could move the article as well.
		if (row.top < box.top || row.bottom > box.bottom) {
			sidebar.scrollTop += (row.top + row.bottom - box.top - box.bottom) / 2;
		}
	}
	createEffect(active, revealCurrent);

	onSettled(() => {
		const phone = window.matchMedia('(width < 40rem) and (scripting: enabled)');
		const resize = () => setMobile(phone.matches);
		resize();
		phone.addEventListener('change', resize);
		const headings = props.headings
			.map((item) => document.getElementById(item.id))
			.filter((el) => el !== null);
		function update() {
			// Headings follow document order. Only inspect a few positions per scroll.
			let start = 0;
			let end = headings.length;
			while (start < end) {
				const mid = Math.floor((start + end) / 2);
				if (headings[mid].getBoundingClientRect().top <= 50) start = mid + 1;
				else end = mid;
			}
			setActive(headings[start - 1]?.id || '');
		}
		update();
		const observer = new ResizeObserver(revealCurrent);
		observer.observe(sidebar);
		window.addEventListener('scroll', update, { passive: true });
		window.addEventListener('resize', update);
		return () => {
			observer.disconnect();
			phone.removeEventListener('change', resize);
			window.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
		};
	});

	function Links(options: { sheet?: boolean; sidebar?: boolean; onSelect?: () => void }) {
		return (
			<nav
				ref={(el) => {
					if (options.sidebar) sidebar = el;
				}}
				aria-label="文章目录"
				class={[
					options.sheet ? 'sheet-links' : 'max-h-[80vh] space-y-1 overflow-y-auto',
					options.sidebar && 'sticky top-8'
				]}
			>
				<For each={props.headings}>
					{(item) => (
						// Let the browser follow the fragment so :target enables smooth scrolling.
						<a
							href={`#${encodeURIComponent(item.id)}`}
							target="_self"
							title={item.text}
							onClick={options.onSelect}
							aria-current={active() === item.id ? 'location' : undefined}
							class={[
								options.sheet
									? 'flex min-h-11 items-center rounded-md border-l-[3px] py-2 pr-2 text-[15px] leading-relaxed text-balance'
									: 'block border-l-2 py-1 pr-1 text-sm leading-[1.55] text-balance',
								'no-underline transition-colors',
								active() === item.id
									? 'border-red-500 bg-red-50 text-red-600'
									: 'border-transparent text-gray-600 hover:border-red-500 hover:text-gray-900'
							]}
							style={{
								'padding-left': `${options.sheet ? item.level * 16 + 8 : item.level * 12 + 12}px`
							}}
						>
							{item.text}
						</a>
					)}
				</For>
			</nav>
		);
	}

	function MobileContents() {
		let sheet!: HTMLDialogElement;
		const [atComments, setAtComments] = createSignal(false);
		onSettled(() => {
			const comments = document.getElementById('comments');
			if (!comments) return;
			const observer = new IntersectionObserver(([entry]) => setAtComments(entry.isIntersecting));
			observer.observe(comments);
			return () => observer.disconnect();
		});

		function open() {
			sheet.showModal();
			const current = sheet.querySelector('[aria-current]');
			if (current) current.scrollIntoView({ block: 'center', behavior: 'instant' });
			else sheet.querySelector('nav')!.scrollTop = 0;
		}
		const close = () => sheet.close();
		let drag: { id: number; y: number; start: number } | undefined;
		// A fast downward swipe can otherwise start a fling that consumes the next tap.
		function preventFling(event: TouchEvent) {
			if (drag && event.cancelable) event.preventDefault();
		}
		function release(event: PointerEvent) {
			if (event.pointerId !== drag?.id) return;
			const distance = event.clientY - drag.y;
			const flick = distance > 22 && distance / (event.timeStamp - drag.start) > 0.48;
			if (event.type === 'pointerup' && (distance > Math.min(78, sheet.offsetHeight / 5) || flick))
				close();
			drag = undefined;
			sheet.style.transition = '';
			sheet.style.translate = '';
		}

		return (
			<>
				<button
					type="button"
					aria-label="打开文章目录"
					aria-haspopup="dialog"
					aria-controls="contents-sheet"
					class="contents-trigger"
					hidden={atComments()}
					onClick={open}
				>
					<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24">
						<path
							d="M8 6h12M8 12h12M8 18h9"
							stroke="currentColor"
							stroke-width="1.9"
							stroke-linecap="round"
						/>
						<g class="fill-red-500">
							<circle cx="3.5" cy="6" r="1.3" />
							<circle cx="3.5" cy="12" r="1.3" />
							<circle cx="3.5" cy="18" r="1.3" />
						</g>
					</svg>
				</button>
				<dialog
					id="contents-sheet"
					aria-labelledby="contents-title"
					ref={(el) => {
						sheet = el;
					}}
					onClick={(event) => {
						if (event.target === sheet) close();
					}}
				>
					<div
						class="shrink-0 touch-none pt-2.5 select-none"
						ref={(handle) => {
							handle.addEventListener('touchmove', preventFling, { passive: false });
						}}
						onPointerDown={(event) => {
							if (!event.isPrimary || event.button !== 0 || event.target.closest('button, a'))
								return;
							event.currentTarget.setPointerCapture(event.pointerId);
							drag = { id: event.pointerId, y: event.clientY, start: event.timeStamp };
							sheet.style.transition = 'none';
						}}
						onPointerMove={(event) => {
							if (drag?.id === event.pointerId)
								sheet.style.translate = `0 ${Math.max(0, event.clientY - drag.y)}px`;
						}}
						onPointerUp={release}
						onPointerCancel={release}
						onLostPointerCapture={release}
					>
						<div class="mx-auto h-1 w-9 rounded-full bg-slate-300" />
						<div class="flex h-14 items-center border-b pr-2 pl-5 text-sm text-slate-600">
							<h2 id="contents-title" class="mr-auto text-lg font-bold text-slate-900">
								文章目录
							</h2>
							<a href="#" target="_self" class="flex h-11 items-center gap-1 px-2" onClick={close}>
								<Icon name="arrowUpToLine" />
								开头
							</a>
							<button
								type="button"
								class="grid size-11 place-items-center"
								aria-label="关闭目录"
								onClick={close}
							>
								<Icon name="x" class="size-5" />
							</button>
						</div>
					</div>
					<Links sheet onSelect={close} />
				</dialog>
			</>
		);
	}

	return (
		<>
			<aside class="absolute top-0 left-full hidden h-full w-[min(20rem,calc((100vw-100%)/2-1.5rem))] pl-8 xl:@min-[60rem]:block">
				<Links sidebar />
			</aside>
			<Show
				when={mobile()}
				fallback={
					<details
						ref={(el) => {
							compact = el;
						}}
						class="inline-contents my-6 rounded-md border px-3 py-2 text-sm xl:@min-[60rem]:hidden"
					>
						<summary class="cursor-pointer">文章目录</summary>
						<Links
							onSelect={() => {
								compact.open = false;
							}}
						/>
					</details>
				}
			>
				<Portal>
					<MobileContents />
				</Portal>
			</Show>
		</>
	);
}
