import { useLocation } from '@solidjs/router';
import { For } from 'solid-js';
import { sortFrom, sorts } from '../lib/data';

export default function SortBar() {
	const location = useLocation();
	function href(sort: string) {
		const params = new URLSearchParams(location.search);
		if (sort) params.set('sort', sort);
		else params.delete('sort');
		return location.pathname + (params.size ? '?' + params : '');
	}

	return (
		<nav class="mb-6 flex gap-2 sm:gap-4" aria-label="排序">
			<For each={sorts}>
				{(item) => (
					<a
						href={href(item.value)}
						aria-current={sortFrom(location.search) === item.value ? 'true' : undefined}
						class={[
							'rounded-full px-3 py-2 text-sm font-medium transition-colors sm:px-4',
							sortFrom(location.search) === item.value
								? 'bg-gray-900 text-white'
								: 'bg-gray-100 text-gray-600 hover:bg-gray-200'
						]}
					>
						{item.name}
					</a>
				)}
			</For>
		</nav>
	);
}
