import { useLocation } from '@solidjs/router';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { PageHead, ResultView } from '../components/Common';
import Gallery from '../components/Gallery';
import SectionHeader from '../components/SectionHeader';
import SortBar from '../components/SortBar';
import { gallerySorts, shorts, sortFrom } from '../lib/data';

export default function Shorts() {
	const location = useLocation();
	const items = createMemo(() => shorts(sortFrom(location.search, gallerySorts)));
	return (
		<>
			<PageHead title="图文" />
			<SectionHeader as="h1" icon="bookImage" title="图文">
				<SortBar options={gallerySorts} />
			</SectionHeader>
			<ResultView result={items()}>
				{(list) => (
					<div class="grid grid-cols-1 gap-8 @min-[34rem]:grid-cols-2 @min-[34rem]:gap-5 @min-[41rem]:grid-cols-3 @min-[55rem]:grid-cols-4">
						<For each={list} fallback={<p class="text-gray-500">暂无图文</p>}>
							{(item, i) => {
								const path = `/shorts/${encodeURIComponent(item.slug)}`;
								const [index, setIndex] = createSignal(0);
								const href = () => (index() ? path + '?image=' + (index() + 1) : path);
								return (
									<article class="min-w-0">
										<Gallery item={item} href={href()} lazy={i() >= 8} onSelect={setIndex} />
										<a href={href()} class="hover:text-accent mt-3.5 block">
											<h2 class="line-clamp-2 leading-snug font-semibold text-balance">
												{item.title}
											</h2>
											<Show when={item.preview}>
												<p class="text-caption mt-1 line-clamp-2 text-sm">{item.preview}</p>
											</Show>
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
