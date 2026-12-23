import { useLocation, type RouteProps } from '@solidjs/router';
import { createMemo, For, Show } from 'solid-js';
import { Cover, DateLabel, PageHead, ResultView, TagLink } from '../components/Common';
import Icon from '../components/Icon';
import SectionHeader from '../components/SectionHeader';
import SortBar from '../components/SortBar';
import { articles, thumbnails, sortFrom } from '../lib/data';

function ArticleList(props: { tag?: string }) {
	const location = useLocation();
	const posts = createMemo(() => articles(sortFrom(location.search), props.tag));
	return (
		<ResultView result={posts()}>
			{(list) => (
				<div class="post-list grid grid-cols-1 gap-6 @min-[34rem]:grid-cols-2 @min-[58rem]:grid-cols-3">
					<For each={list} fallback={<p class="text-gray-500">暂无文章</p>}>
						{(post, index) => (
							<article class="group relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card hover:shadow-sm motion-safe:transition-shadow">
								<div class="post-cover aspect-video overflow-hidden">
									<Cover
										image={post.image}
										title={post.title}
										size="card"
										priority={index() === 0}
										lazy={index() >= 6}
									/>
								</div>
								<div class="post-info grid flex-1 grid-cols-1 grid-rows-[auto_1fr_auto] gap-2 p-4">
									<h3 class="min-h-10 leading-tight font-semibold text-gray-900">
										<a
											href={`/articles/${encodeURIComponent(post.slug)}`}
											class="after:absolute after:inset-0"
										>
											{post.title}
										</a>
									</h3>
									<p class="text-caption line-clamp-2 text-sm leading-[1.6]">{post.preview}</p>
									<div class="post-stats text-caption mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs whitespace-nowrap">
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
										<div class="post-date ml-auto">
											<DateLabel date={post.publishedAt} relative />
										</div>
									</div>
								</div>
							</article>
						)}
					</For>
				</div>
			)}
		</ResultView>
	);
}

export function Home() {
	const gallery = createMemo(() => thumbnails());
	return (
		<>
			<PageHead />
			<section class="mb-6">
				<SectionHeader as="h2" icon="bookImage" title="图文">
					<a href="/shorts" class="section-action gap-px">
						全部
						<Icon name="chevronRight" class="size-4" />
					</a>
				</SectionHeader>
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
										class="group tooltip max-sm:nth-[n+5]:hidden"
										data-tip={item.title}
										aria-label={item.title}
									>
										<div class="aspect-square overflow-hidden rounded-lg">
											<Cover
												image={item.image}
												title={item.title}
												size="thumb"
												lazy={index() >= 4}
											/>
										</div>
									</a>
								)}
							</For>
						</div>
					)}
				</Show>
			</section>
			<section id="posts" tabindex="-1" class="home-posts scroll-mt-4">
				<SectionHeader as="h2" icon="bookText" title="文章">
					<SortBar />
				</SectionHeader>
				<ArticleList />
			</section>
		</>
	);
}

export function Tag(props: RouteProps<'/tags/:tag'>) {
	return (
		<>
			<PageHead title={props.params.tag} />
			<SectionHeader as="h1" icon="tag" title={props.params.tag}>
				<SortBar />
			</SectionHeader>
			<ArticleList tag={props.params.tag} />
		</>
	);
}
