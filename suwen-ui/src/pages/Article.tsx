import { query, revalidate, type RouteProps } from '@solidjs/router';
import type { Zoom } from 'medium-zoom';
import { createMemo, createSignal, For, NoHydration, onSettled, Show, useContext } from 'solid-js';
import { DateLabel, PageHead, ResultView, TagLink } from '../components/Common';
import Comments from '../components/Comments';
import Contents from '../components/Contents';
import Icon from '../components/Icon';
import { request } from '../lib/api';
import { article, articleHtml, articlePath, articles } from '../lib/data';
import { SiteContext } from '../lib/site';
import type { ArticleBySlug, Comment } from '../lib/type';

function ArticleSummary(props: { text: string }) {
	const [expanded, setExpanded] = createSignal(false);
	return (
		<section class="article-summary">
			<h3 class="flex items-center gap-2 text-lg font-semibold">
				<Icon name="sparkles" />
				AI 摘要
			</h3>
			<button
				type="button"
				class="group w-full items-center gap-1.5 text-sm"
				aria-expanded={expanded() ? 'true' : 'false'}
				aria-controls="article-summary-text"
				onClick={() => setExpanded((open) => !open)}
			>
				<Icon name="sparkles" class="size-[15px] text-red-500" />
				文章摘要
				<span class="ml-auto" aria-hidden="true">
					{expanded() ? '收起' : '展开'}
				</span>
				<Icon
					name="chevronDown"
					class="size-3.5 group-aria-expanded:rotate-180 motion-safe:transition-transform motion-safe:duration-200"
				/>
			</button>
			<div id="article-summary-text">
				<div class="text-gray-600">
					<For each={props.text.split('\n').filter((line) => line.trim())}>
						{(line) => <p>{line}</p>}
					</For>
				</div>
			</div>
		</section>
	);
}

function Reading(props: {
	slug: string;
	post: ArticleBySlug;
	liked: boolean | null;
	comments: Comment[] | null;
}) {
	const { me, refreshIdentity, postInteraction } = useContext(SiteContext);
	const [views, setViews] = createSignal(() => props.post.viewCount);
	const [likes, setLikes] = createSignal(() => props.post.likeCount);
	const [liked, setLiked] = createSignal<boolean | null>((previous) => {
		// A new visitor after session expiry has no likes, even if the account did.
		const viewer = me();
		return viewer?.isAnonymous && !viewer.id ? false : (previous ?? props.liked);
	});
	const [busy, setBusy] = createSignal(false);
	const [failure, setFailure] = createSignal('');
	const [comments, setComments] = createSignal(() => props.comments);
	const path = () => articlePath(props.slug);
	let content!: HTMLDivElement;

	onSettled(() => {
		const slug = props.slug;
		let disposed = false;
		let zoom: Zoom | undefined;
		const images = content.querySelectorAll('img');
		if (images.length) {
			void import('medium-zoom').then((module) => {
				if (!disposed) zoom = module.default(images);
			});
		}
		// Hover preloading and SSR must never count as reads.
		void request<number>(`${path()}/views`, { method: 'POST' })
			.then((count) => {
				if (!disposed) setViews(count);
				revalidate(articles.key);
			})
			.catch(() => {
				/* Leave the server-rendered count visible. */
			});
		return () => {
			disposed = true;
			zoom?.detach();
			// A return visit must see the latest likes and comments.
			query.delete(article.keyFor(slug));
		};
	});

	async function toggleLike() {
		if (busy()) return;
		setBusy(true);
		setFailure('');
		try {
			if (!me()) await refreshIdentity();
			const url = `${path()}/likes` as const;
			const current = liked() ?? (await request<boolean>(url, { personalized: true }));
			const count = await postInteraction(url, { like: !current });
			setLikes(count);
			setLiked(!current);
			await refreshIdentity();
		} catch {
			setFailure('点赞失败，请重试');
		} finally {
			setBusy(false);
		}
	}

	return (
		<div class="mx-auto max-w-4xl">
			<PageHead title={props.post.title} description={props.post.intro || props.post.summary} />
			<article class="prose max-w-none prose-video:rounded-md prose-img:rounded-md">
				<h1 class="text-center text-xl max-sm:mb-3 max-sm:text-balance sm:text-3xl">
					{props.post.title}
				</h1>
				<div class="not-prose flex flex-wrap items-center justify-center gap-4 text-sm text-gray-500">
					<DateLabel date={props.post.publishedAt} />
					<Show when={props.post.tags.length}>
						<div class="flex flex-wrap items-center justify-center gap-2">
							<For each={props.post.tags}>{(tag) => <TagLink tag={tag} hash />}</For>
						</div>
					</Show>
					<span class="flex items-center gap-1" title="阅读">
						<Icon name="eye" />
						{views()}
					</span>
				</div>
				<Show when={props.post.summary?.trim()}>
					{(summary) => <ArticleSummary text={summary()} />}
				</Show>
				<div class="relative">
					<Show when={props.post.toc.length}>
						<div class="not-prose">
							<Contents headings={props.post.toc} />
						</div>
					</Show>
					<div
						class="article-body"
						ref={(el) => {
							content = el;
						}}
					>
						<NoHydration>
							<div innerHTML={articleHtml(props.post)} />
						</NoHydration>
					</div>
					<aside class="article-actions not-prose">
						<div class="flex justify-center gap-4">
							<button
								type="button"
								class="article-action"
								aria-label={liked() ? '取消点赞' : '点赞'}
								aria-pressed={liked() === null ? undefined : liked() ? 'true' : 'false'}
								disabled={busy()}
								onClick={toggleLike}
							>
								<Icon name="thumbsUp" class={liked() ? 'size-6 text-red-500' : 'size-6'} />
								<span>{likes()}</span>
							</button>
							<a href="#comments" target="_self" class="article-action" aria-label="跳转到评论">
								<Icon name="messageSquareCode" class="size-6" />
								<span>{comments()?.length ?? props.post.commentCount}</span>
							</a>
							<Show when={failure()}>
								<span class="text-xs text-red-600" role="alert">
									{failure()}
								</span>
							</Show>
						</div>
					</aside>
				</div>
			</article>
			<Comments path={`${path()}/comments`} comments={comments()} update={setComments} />
		</div>
	);
}

export default function Article(props: RouteProps<'/articles/:slug'>) {
	const data = createMemo(() => article(props.params.slug));
	return (
		<Show when={data()} keyed>
			{(page) => (
				<ResultView result={page.post}>
					{(post) => (
						<Reading slug={page.slug} post={post} comments={page.comments} liked={page.liked} />
					)}
				</ResultView>
			)}
		</Show>
	);
}
