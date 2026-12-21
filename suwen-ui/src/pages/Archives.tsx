import { createMemo, For } from 'solid-js';
import { DateLabel, PageHead, ResultView } from '../components/Common';
import Icon from '../components/Icon';
import { archives } from '../lib/data';

export default function Archives() {
	const data = createMemo(() => archives());
	return (
		<ResultView result={data()}>
			{([tags, years]) => (
				<>
					<PageHead title="归档" />
					<h1 class="mb-6 flex items-center gap-2 text-xl font-extrabold sm:text-3xl">
						<Icon name="archive" class="size-7" />
						归档
					</h1>
					<h2 class="mb-4 text-lg">标签</h2>
					<div class="mb-6 flex flex-wrap gap-2">
						<For each={tags}>
							{(tag) => (
								<a
									href={`/tags/${encodeURIComponent(tag.tagName)}`}
									class="rounded-full bg-gray-200 px-3 py-1 text-sm text-gray-800 hover:bg-gray-300"
								>
									{tag.tagName} ({tag.count})
								</a>
							)}
						</For>
					</div>
					<For each={years}>
						{([year, posts]) => (
							<>
								<h2 class="mt-5 mb-4 text-lg">{year} 年</h2>
								<For each={posts}>
									{(post) => (
										<a
											href={`/articles/${encodeURIComponent(post.slug)}`}
											class="flex items-center justify-between gap-4 rounded-lg px-3 py-2 transition-colors hover:bg-gray-100"
										>
											<span>{post.title}</span>
											<span class="shrink-0 text-sm text-gray-500">
												<DateLabel date={post.publishedAt} />
											</span>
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
