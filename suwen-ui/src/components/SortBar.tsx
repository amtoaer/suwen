import { useLocation } from '@solidjs/router';
import { For } from 'solid-js';
import { sortFrom, sorts } from '../lib/data';

export default function SortBar(props: { options?: typeof sorts }) {
	const location = useLocation();
	const selected = () => sortFrom(location.search, props.options);
	function href(sort: string) {
		const params = new URLSearchParams(location.search);
		if (sort) params.set('sort', sort);
		else params.delete('sort');
		return location.pathname + (params.size ? '?' + params : '');
	}

	return (
		<nav class="flex flex-wrap justify-end gap-x-4 sm:gap-x-6" aria-label="排序">
			<For each={props.options ?? sorts}>
				{(item) => (
					<a
						href={href(item.value)}
						noscroll
						aria-current={selected() === item.value ? 'true' : undefined}
						class="section-action aria-current:text-accent -mx-2 px-2 aria-current:font-semibold"
					>
						{item.name}
					</a>
				)}
			</For>
		</nav>
	);
}
