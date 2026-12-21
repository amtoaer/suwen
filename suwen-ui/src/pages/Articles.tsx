import { useLocation, type RouteProps } from '@solidjs/router';
import { createMemo, For, Show } from 'solid-js';
import { Cover, DateLabel, PageHead, ResultView, TagLink } from '../components/Common';
import SortBar from '../components/SortBar';
import Icon from '../components/Icon';
import { articles, thumbnails, sortFrom } from '../lib/data';

function ArticleList(props: { tag?: string }) {
	const location = useLocation();
	const posts = createMemo(() => articles(sortFrom(location.search), props.tag));
	return (
		<>
			<SortBar />
			<ResultView result={posts()}>
				{(list) => (
					<div class="grid grid-cols-1 gap-6 sm:grid-cols-3">
						<For each={list} fallback={<p class="text-gray-500">暂无文章</p>}>
							{(post, index) => (
								<article class="group relative flex min-w-0 flex-col gap-6 overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-lg">
									<div class="aspect-video overflow-hidden">
										<Cover
											image={post.image}
											title={post.title}
											size="card"
											priority={index() === 0}
											lazy={index() >= 6}
										/>
									</div>
									<div class="grid flex-1 grid-rows-[auto_1fr_auto_auto] gap-2 px-4 pb-4">
										<h3 class="min-h-10 leading-tight font-semibold text-gray-900">
											<a
												href={`/articles/${encodeURIComponent(post.slug)}`}
												class="after:absolute after:inset-0"
											>
												{post.title}
											</a>
										</h3>
										<p class="line-clamp-2 text-sm leading-relaxed text-gray-600">{post.preview}</p>
										<div class="flex items-center gap-4 text-xs text-gray-500">
											<Show when={post.tag}>
												<TagLink tag={post.tag} />
											</Show>
											<span class="flex items-center gap-1" title="阅读">
												<Icon name="eye" class="size-3" />
												{post.viewCount}
											</span>
											<span class="flex items-center gap-1" title="评论">
												<Icon name="messageSquare" class="size-3" />
												{post.commentCount}
											</span>
										</div>
										<div class="pl-1 text-xs text-gray-400">
											<DateLabel date={post.publishedAt} relative />
										</div>
									</div>
								</article>
							)}
						</For>
					</div>
				)}
			</ResultView>
		</>
	);
}

export function Home() {
	const gallery = createMemo(() => thumbnails());
	return (
		<>
			<PageHead />
			<section class="mb-8">
				<div class="mb-4 flex items-center justify-between">
					<h2 class="flex items-center gap-2 text-lg font-semibold text-gray-900">
						<Icon name="bookImage" />
						图文
					</h2>
					<a href="/shorts" aria-label="更多图文" class="tooltip" data-tip="更多图文">
						<Icon name="chevronRight" class="size-5" />
					</a>
				</div>
				<Show
					when={gallery().data}
					fallback={<p class="text-sm text-gray-500">暂时无法加载图文</p>}
				>
					{(items) => (
						<div class="grid grid-cols-4 gap-2 sm:grid-cols-8 sm:gap-4">
							<For each={items()}>
								{(item, index) => (
									<a
										href={`/shorts/${encodeURIComponent(item.slug)}`}
										class="group tooltip"
										data-tip={item.title}
										aria-label={item.title}
									>
										<div class="aspect-square overflow-hidden rounded-lg">
											<Cover
												image={item.image}
												title={item.title}
												size="thumb"
												lazy={index() >= 8}
											/>
										</div>
									</a>
								)}
							</For>
						</div>
					)}
				</Show>
			</section>
			<ArticleList />
		</>
	);
}

export function Tag(props: RouteProps<'/tags/:tag'>) {
	return (
		<>
			<PageHead title={props.params.tag} />
			<h1 class="mb-6 flex items-center gap-2 text-xl font-extrabold sm:text-3xl">
				<Icon name="tag" class="size-7" />
				{props.params.tag}
			</h1>
			<ArticleList tag={props.params.tag} />
		</>
	);
}
