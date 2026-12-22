import { createSignal, For, onSettled } from 'solid-js';
import type { TocItem } from '../lib/type';

export default function Contents(props: { headings: TocItem[] }) {
	const [active, setActive] = createSignal('');
	let compact!: HTMLDetailsElement;

	onSettled(() => {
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
		window.addEventListener('scroll', update, { passive: true });
		window.addEventListener('resize', update);
		return () => {
			window.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
		};
	});

	function Links() {
		return (
			<nav aria-label="文章目录" class="max-h-[80vh] space-y-1 overflow-y-auto">
				<For each={props.headings}>
					{(item) => (
						// Let the browser follow the fragment so :target enables smooth scrolling.
						<a
							href={`#${encodeURIComponent(item.id)}`}
							target="_self"
							title={item.text}
							onClick={() => {
								compact.open = false;
							}}
							aria-current={active() === item.id ? 'location' : undefined}
							class={[
								'block truncate border-l-2 py-1 text-sm no-underline transition-colors',
								active() === item.id
									? 'border-red-500 bg-red-50 text-red-600'
									: 'border-transparent text-gray-600 hover:border-red-500 hover:text-gray-900'
							]}
							style={{ 'padding-left': `${item.level * 12 + 12}px` }}
						>
							{item.text}
						</a>
					)}
				</For>
			</nav>
		);
	}

	return (
		<>
			<aside class="absolute top-0 left-full hidden h-full w-[min(20rem,calc((100vw-56rem)/2-1.5rem))] pl-8 xl:block">
				<div class="sticky top-8">
					<Links />
				</div>
			</aside>
			<details
				ref={(el) => {
					compact = el;
				}}
				class="my-6 rounded-md border px-3 py-2 text-sm xl:hidden"
			>
				<summary class="cursor-pointer">文章目录</summary>
				<Links />
			</details>
		</>
	);
}
