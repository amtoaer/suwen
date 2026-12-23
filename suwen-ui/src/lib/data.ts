import { query } from '@solidjs/router';
import { getRequestEvent } from '@solidjs/web';
import { load, request } from './api';
import type { Archive, ArticleByList, ArticleBySlug, Comment, Short, TagWithCount } from './type';

export const gallerySorts = [
	{ name: '最新', value: '' },
	{ name: '最热', value: 'trending' }
];
export const sorts = [...gallerySorts, { name: '最多评论', value: 'top-comments' }];

export function sortFrom(search: string, options = sorts) {
	const sort = new URLSearchParams(search).get('sort');
	return options.find((item) => item.value === sort)?.value ?? '';
}

function by(sort: string) {
	return sort ? '?sort=' + encodeURIComponent(sort) : '';
}

// Keep the argument list identical for preloads and renders. The router hashes all arguments.
export const articles = query((sort: string, tag: string | undefined) => {
	const path: `/api/${string}` = tag
		? `/api/tags/${encodeURIComponent(tag)}/articles`
		: '/api/articles';
	return load(
		request<ArticleByList[]>(`${path}${by(sort)}`).then((posts) =>
			posts.map(({ coverImages, tags, intro, summary, ...post }) => ({
				...post,
				image: coverImages[0],
				tag: tags[0],
				preview: intro || summary
			}))
		)
	);
}, 'articles');

export const thumbnails = query(
	() =>
		load(
			request<Short[]>('/api/shorts', { timeout: 2500 }).then((items) =>
				items
					.slice(0, 8)
					.map(({ slug, title, coverImages }) => ({ slug, title, image: coverImages[0] }))
			)
		),
	'thumbnails'
);

// The API already renders Markdown. Keep inline text together and separate blocks.
function shortPreview({ renderedHtml, content }: Short) {
	const text = renderedHtml
		? renderedHtml
				.replace(/<br\s*\/?\s*>|<\/(?:p|li|h[1-6]|blockquote|td|th)>/gi, ' ')
				.replace(/<[^>]+>/g, '')
				.replace(/&lt;/g, '<')
				.replace(/&gt;/g, '>')
				.replace(/&quot;/g, '"')
				.replace(/&#(?:39|x27);|&apos;/gi, "'")
				.replace(/&nbsp;/g, ' ')
				.replace(/&amp;/g, '&')
		: content
				.replace(/^\s*(?:>+|#{1,6}|[-*+])\s+/gm, '')
				.replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
				.replace(/~~|\*\*|`/g, '');
	return text.replace(/\s+/g, ' ').trim();
}

export const shorts = query(
	(sort: string) =>
		load(
			request<Short[]>(`/api/shorts${by(sort)}`).then((items) =>
				items.map((item) => ({
					slug: item.slug,
					title: item.title,
					coverImages: item.coverImages,
					preview: shortPreview(item)
				}))
			)
		),
	'shorts'
);

export const short = query(
	(slug: string) => load(request<Short>(`/api/shorts/${encodeURIComponent(slug)}`)),
	'short'
);

export const archives = query(
	() =>
		load(
			Promise.all([
				request<TagWithCount[]>('/api/tags'),
				request<[number, Archive[]][]>('/api/archives')
			])
		),
	'archives'
);

export function articlePath(slug: string) {
	return `/api/articles/${encodeURIComponent(slug)}` as const;
}

export const article = query(async (slug: string) => {
	const event = import.meta.env.SSR ? getRequestEvent() : undefined;
	const path = articlePath(slug);
	const [post, liked, comments] = await Promise.all([
		load(request<ArticleBySlug>(path)),
		request<boolean>(`${path}/likes`, { personalized: true, timeout: 2500 }).catch(() => null),
		request<Comment[]>(`${path}/comments`, { timeout: 2500 }).catch(() => null)
	]);
	// The Markdown is already in the document. Only client navigations need it
	// in the query response. Keep the SSR copy local to this request.
	if (event && post.data) {
		event.locals.articleHtml = post.data.renderedHtml;
		post.data.renderedHtml = '';
	}
	return { slug, post, liked, comments };
}, 'article');

export function articleHtml(post: ArticleBySlug): string {
	return import.meta.env.SSR ? getRequestEvent()!.locals.articleHtml : post.renderedHtml;
}
