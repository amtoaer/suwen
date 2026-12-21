import { useLocation } from '@solidjs/router';
import { createMemo, For } from 'solid-js';
import { PageHead, ResultView } from '../components/Common';
import Gallery from '../components/Gallery';
import SortBar from '../components/SortBar';
import { shorts, sortFrom } from '../lib/data';

export default function Shorts() {
	const location = useLocation();
	const items = createMemo(() => shorts(sortFrom(location.search)));
	return (
		<>
			<PageHead title="图文" />
			<SortBar />
			<ResultView result={items()}>
				{(list) => (
					<div class="grid grid-cols-1 gap-8 sm:grid-cols-2 sm:gap-5 md:grid-cols-4">
						<For each={list} fallback={<p class="text-gray-500">暂无图文</p>}>
							{(item, i) => {
								const href = `/shorts/${encodeURIComponent(item.slug)}`;
								return (
									<article class="min-w-0">
										<Gallery item={item} href={href} lazy={i() >= 8} />
										<a href={href} class="line-clamp-2">
											<h2 class="font-bold">{item.title}</h2>
											<p class="text-sm text-gray-500">{item.content}</p>
										</a>
									</article>
								);
							}}
						</For>
					</div>
				)}
			</ResultView>
		</>
	);
}
