import { createMemo, For, Show } from 'solid-js';
import { PageHead, ResultView } from '../components/Common';
import Icon from '../components/Icon';
import SectionHeader from '../components/SectionHeader';
import { archives } from '../lib/data';

export default function Archives() {
	const data = createMemo(() => archives());
	return (
		<ResultView result={data()}>
			{([tags, years]) => (
				<>
					<PageHead title="归档" />
					<SectionHeader as="h1" icon="archive" title="归档">
						<Show when={tags.length}>
							<details class="group contents [&::details-content]:w-full">
								<summary class="section-action cursor-pointer gap-1 [&::-webkit-details-marker]:hidden">
									<Icon name="chevronRight" class="size-4 group-open:rotate-90" />
									标签（{tags.length}）
								</summary>
								<div class="mt-3 hidden w-full flex-wrap gap-2 group-open:flex">
									<For each={tags}>
										{(tag) => (
											<a
												href={`/tags/${encodeURIComponent(tag.tagName)}`}
												class="bg-muted hover:text-accent rounded-md px-3 py-1.5 text-sm text-gray-700"
											>
												{tag.tagName} ({tag.count})
											</a>
										)}
									</For>
								</div>
							</details>
						</Show>
					</SectionHeader>
					<For each={years}>
						{([year, posts]) => (
							<>
								<h2 class="mt-5 mb-1.5 text-lg font-semibold first-of-type:mt-0">{year} 年</h2>
								<For each={posts}>
									{(post) => (
										<a
											href={`/articles/${encodeURIComponent(post.slug)}`}
											class="hover:text-accent grid grid-cols-[3.25rem_minmax(0,1fr)] items-baseline border-b border-[#eceef2] py-2.75 leading-6 sm:grid-cols-[minmax(0,1fr)_max-content] sm:gap-x-4"
										>
											<time
												datetime={post.publishedAt}
												title={post.publishedAt.slice(0, 10)}
												class="text-caption text-sm tabular-nums sm:order-last"
											>
												{post.publishedAt.slice(5, 10).replace('-', '/')}
											</time>
											<span class="text-balance">{post.title}</span>
										</a>
									)}
								</For>
							</>
						)}
					</For>
				</>
			)}
		</ResultView>
	);
}
