import { revalidate } from '@solidjs/router';
import { createSignal, For, onSettled, Show, useContext } from 'solid-js';
import { request } from '../lib/api';
import { articles } from '../lib/data';
import { SiteContext } from '../lib/site';
import type { Comment } from '../lib/type';
import { Avatar, DateLabel } from './Common';
import Icon from './Icon';

type Props = {
	path: `/api/${string}`;
	comments: Comment[] | null;
	update: (list: Comment[]) => void;
};

export default function Comments(props: Props) {
	const { me, refreshIdentity, postInteraction } = useContext(SiteContext);
	const [replyTo, setReplyTo] = createSignal<number | null>(null);
	const [drafts, setDrafts] = createSignal<Record<number, string>>({});
	const [busy, setBusy] = createSignal(false);
	const [failure, setFailure] = createSignal('');
	const [stale, setStale] = createSignal(false);

	// The article path stays the same across OAuth, query strings and anchors.
	const prefix = `suwen:draft:${props.path}:`;
	function readDraft(key: number | 'reply') {
		try {
			return sessionStorage.getItem(prefix + key);
		} catch {
			return null;
		}
	}

	function storeDraft(key: number | 'reply', value: string) {
		try {
			if (value) sessionStorage.setItem(prefix + key, value);
			else sessionStorage.removeItem(prefix + key);
		} catch {
			// Keep the in-memory draft when storage is blocked or full.
		}
	}

	function selectReply(id: number | null) {
		setReplyTo(id);
		storeDraft('reply', id === null ? '' : String(id));
	}

	onSettled(() => {
		const id = Number(readDraft('reply'));
		if (id > 0 && readDraft(id)) setReplyTo(id);
	});

	async function refreshComments() {
		try {
			props.update(await request<Comment[]>(props.path));
			setStale(false);
		} catch {
			setStale(true);
		}
	}

	async function submit(parentId?: number) {
		const key = parentId ?? 0;
		const draft = drafts()[key];
		const content = draft?.trim();
		if (!content || busy()) return;
		setBusy(true);
		setFailure('');
		try {
			await postInteraction(props.path, { content, parent_id: parentId });
			setDrafts((prev) => ({ ...prev, [key]: '' }));
			// A new draft may have been started after navigating away and back.
			if (readDraft(key) === draft) storeDraft(key, '');
			if (parentId && replyTo() === parentId) selectReply(null);
			revalidate(articles.key);
			await Promise.all([refreshComments(), refreshIdentity()]);
		} catch {
			setFailure('评论提交失败，已保留输入内容，请重试。');
		} finally {
			setBusy(false);
		}
	}

	async function remove(comment: Comment, reply: boolean) {
		if (busy() || !confirm(reply ? '确定要删除这条回复吗？' : '确定要删除这条评论吗？')) return;
		setBusy(true);
		setFailure('');
		try {
			await request<null>(props.path, { method: 'DELETE', json: { id: comment.id } });
			await refreshComments();
		} catch {
			setFailure('删除失败，请稍后重试。');
		} finally {
			setBusy(false);
		}
	}

	function Editor(editor: { parent?: Comment }) {
		const key = () => editor.parent?.id ?? 0;
		const text = () => drafts()[key()] || '';
		onSettled(() => {
			const id = key();
			if (drafts()[id] !== undefined) return;
			const saved = readDraft(id);
			if (saved) setDrafts((prev) => ({ ...prev, [id]: saved }));
		});
		const placeholder = () =>
			editor.parent ? '回复 ' + editor.parent.commenter.displayName : '写下你的评论';
		return (
			<form
				class="flex items-start gap-3"
				onSubmit={(event) => {
					event.preventDefault();
					void submit(editor.parent?.id);
				}}
			>
				<Avatar
					name={me()?.displayName || '访客'}
					src={me()?.avatarUrl}
					class={editor.parent ? 'size-8' : 'size-10'}
				/>
				<div class="min-w-0 flex-1">
					<textarea
						value={text()}
						onInput={(event) => {
							const value = event.currentTarget.value;
							const id = key();
							storeDraft(id, value);
							setDrafts((prev) => ({ ...prev, [id]: value }));
						}}
						placeholder={placeholder()}
						aria-label={placeholder()}
						rows={3}
						disabled={busy() || !me()}
						class={[
							'block w-full resize-none rounded-lg border border-gray-200 bg-white text-gray-700 placeholder-gray-400 focus:outline-2 focus:outline-red-200',
							editor.parent ? 'p-3 text-sm' : 'p-4'
						]}
					/>
					<div class={['mt-3 flex justify-end gap-2', editor.parent ? 'text-xs' : 'text-sm']}>
						<Show when={editor.parent}>
							<button
								type="button"
								class="rounded-full bg-gray-100 px-3 py-1 text-gray-600 hover:bg-gray-200"
								onClick={() => selectReply(null)}
							>
								取消
							</button>
						</Show>
						<button
							type="submit"
							disabled={!text().trim() || busy() || !me()}
							class={[
								'rounded-full bg-red-500 font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-50',
								editor.parent ? 'px-3 py-1' : 'px-4 py-2'
							]}
						>
							{busy() && text().trim() ? '提交中…' : '提交'}
						</button>
					</div>
				</div>
			</form>
		);
	}

	function Entry(entry: { item: Comment; reply?: boolean }) {
		const item = () => entry.item;
		const author = () => item().commenter;
		const replying = () => replyTo() === item().id;
		return (
			<div
				class={[
					'flex gap-3',
					entry.reply
						? 'text-sm'
						: 'border-t border-dashed border-gray-200 pt-5 first:border-0 first:pt-0'
				]}
			>
				<Avatar
					name={author().displayName}
					src={author().avatarUrl}
					class={entry.reply ? 'size-8' : 'size-10'}
				/>
				<div class="min-w-0 flex-1">
					<div class="mb-2 flex flex-wrap items-center gap-2">
						<span class="font-medium text-orange-500">{author().displayName}</span>
						<span class="text-gray-400">•</span>
						<span class={['text-gray-500', entry.reply ? 'text-xs' : 'text-sm']}>
							<DateLabel date={item().createdAt} relative />
						</span>
					</div>
					<p class="mb-3 leading-relaxed whitespace-pre-wrap text-gray-700">
						{item().isDeleted ? (entry.reply ? '该回复已删除' : '该评论已删除') : item().content}
					</p>
					<div class="flex items-center gap-5 text-sm text-gray-500">
						<Show when={!entry.reply}>
							<button
								type="button"
								class="flex items-center gap-1 hover:text-orange-400"
								aria-expanded={replying() ? 'true' : 'false'}
								onClick={() => selectReply(replying() ? null : item().id)}
							>
								<Icon name="messageCircle" />
								回复 {item().replies.length}
							</button>
						</Show>
						<Show
							when={!item().isDeleted && (me()?.isAdmin || (me()?.id && me()?.id === author().id))}
						>
							<button
								type="button"
								class="flex items-center gap-1 hover:text-red-400"
								disabled={busy()}
								onClick={() => remove(item(), !!entry.reply)}
							>
								<Icon name="trash" />
								删除
							</button>
						</Show>
					</div>
					<Show when={replying()}>
						<div class="mt-4">
							<Editor parent={item()} />
						</div>
					</Show>
					<Show when={item().replies.length}>
						<div class="mt-4 space-y-4">
							<For each={item().replies}>{(reply) => <Entry item={reply} reply />}</For>
						</div>
					</Show>
				</div>
			</div>
		);
	}

	return (
		<section class="mt-12 scroll-mt-4" id="comments">
			<h2 class="mb-8 border-b pb-2 text-lg font-medium text-gray-900">
				{props.comments ? `${props.comments.length} 条评论` : '评论'}
			</h2>
			<Show when={!me()}>
				<p class="mb-3 text-sm text-gray-500">
					暂时无法获取身份。
					<button class="underline" onClick={refreshIdentity}>
						重试
					</button>
				</p>
			</Show>
			<Editor />
			<Show when={failure()}>
				<p class="text-sm text-red-600" role="alert">
					{failure()}
				</p>
			</Show>
			<Show when={stale() || !props.comments}>
				<p class="mt-4 text-sm text-gray-500" role="status">
					暂时无法加载评论。
					<button class="underline" onClick={refreshComments}>
						重新加载
					</button>
				</p>
			</Show>
			<Show when={props.comments}>
				{(list) => (
					<div class="mt-8 space-y-4">
						<For
							each={list()}
							fallback={
								<div class="py-12 text-center text-gray-400">
									<Icon name="messageCircle" class="mx-auto mb-3 size-12 opacity-30" />
									<p>暂无评论，快来抢沙发吧！</p>
								</div>
							}
						>
							{(comment) => <Entry item={comment} />}
						</For>
					</div>
				)}
			</Show>
		</section>
	);
}
