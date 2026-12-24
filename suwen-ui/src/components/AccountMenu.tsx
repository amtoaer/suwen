import { createEffect, createSignal, Match, Show, Switch, useContext } from 'solid-js';
import { request } from '../lib/api';
import { SiteContext } from '../lib/site';
import { Avatar } from './Common';
import Icon from './Icon';

function login() {
	// Read the browser URL at click time, including fragments absent from SSR.
	const { pathname, search, hash } = window.location;
	const params = new URLSearchParams({ return_to: pathname + search + hash });
	window.location.assign('/api/auth/github?' + params);
}

export default function AccountMenu() {
	const { site, me, refreshIdentity } = useContext(SiteContext);
	const viewerName = () => me()?.displayName || '访客';
	const signedIn = () => me()?.isAnonymous === false;
	const [open, setOpen] = createSignal(false);
	const [busy, setBusy] = createSignal(false);
	const [failed, setFailed] = createSignal(false);
	let account!: HTMLDivElement;
	let trigger!: HTMLButtonElement;

	createEffect(open, (visible) => {
		if (!visible) return;
		const controller = new AbortController();
		const { signal } = controller;
		function dismiss(event: Event) {
			if (!event.composedPath().includes(account)) setOpen(false);
		}
		document.addEventListener('pointerdown', dismiss, { signal });
		document.addEventListener('focusin', dismiss, { signal });
		document.addEventListener(
			'keydown',
			(event) => {
				if (event.key === 'Escape') {
					setOpen(false);
					trigger.focus({ preventScroll: true });
				}
			},
			{ signal }
		);
		return () => controller.abort();
	});

	async function logout() {
		if (busy()) return;
		setBusy(true);
		setFailed(false);
		try {
			await request<null>('/api/auth/logout', { method: 'POST' });
			// Reload the identity, like state and comment permissions together through SSR.
			window.location.reload();
		} catch {
			setBusy(false);
			setFailed(true);
		}
	}

	return (
		<div
			class="relative"
			ref={(el) => {
				account = el;
			}}
		>
			<button
				type="button"
				ref={(el) => {
					trigger = el;
				}}
				class="group flex h-11 items-center rounded-lg px-2 text-gray-600 hover:bg-muted aria-expanded:bg-gray-50 aria-expanded:text-gray-800 motion-safe:transition-colors sm:h-10"
				aria-label={`账号菜单，${viewerName()}`}
				aria-expanded={open() ? 'true' : 'false'}
				aria-controls="account-panel"
				onClick={() => setOpen((value) => !value)}
			>
				<span aria-hidden="true">
					<Avatar name={viewerName()} src={me()?.avatarUrl} class="size-7" />
				</span>
				<span class="ml-2 max-w-48 truncate text-sm font-medium max-sm:sr-only">
					{viewerName()}
				</span>
				<Icon
					name="chevronDown"
					class="ml-1 size-4 group-aria-expanded:rotate-180 motion-safe:transition-transform motion-safe:duration-150"
				/>
			</button>
			<div
				id="account-panel"
				class={['account-panel', signedIn() ? 'w-[10.375rem] sm:w-36' : 'w-68']}
				role="group"
				aria-label="账号操作"
				inert={!open()}
			>
				<Switch>
					<Match when={!me()}>
						<p class="px-2.5 py-2 text-sm text-caption">
							暂时无法获取身份。
							<button type="button" class="underline" onClick={refreshIdentity}>
								重试
							</button>
						</p>
					</Match>
					<Match when={signedIn()}>
						<p class="mx-2.5 mb-1 border-b py-1.5 text-sm text-caption sm:hidden">{viewerName()}</p>
						<button type="button" class="account-action" disabled={busy()} onClick={logout}>
							<Icon name="logOut" class="size-[19px]" />
							{busy() ? '登出中…' : '登出'}
						</button>
						<Show when={failed()}>
							<p class="px-2.5 py-1 text-xs text-red-600" role="alert">
								登出失败，请重试。
							</p>
						</Show>
					</Match>
					<Match when={me()?.isAnonymous}>
						<button
							type="button"
							class="account-action"
							disabled={!site.githubLoginEnabled}
							aria-describedby="login-note"
							onClick={login}
						>
							<Icon name="github" class="size-[19px]" />
							GitHub 登录
							<Show when={site.githubLoginEnabled}>
								<Icon name="arrowUpRight" class="ml-auto size-4 text-gray-500" />
							</Show>
						</button>
						<p
							id="login-note"
							class="mx-2.5 mt-1 border-t pt-2.5 pb-1.5 text-[13px] leading-[1.6] text-pretty text-caption"
						>
							{site.githubLoginEnabled
								? '首次注册时，新账号会继承当前浏览器的匿名点赞和评论。旧评论将显示你的 GitHub 用户名和头像。'
								: '本站暂未开启 GitHub 登录。'}
						</p>
					</Match>
				</Switch>
			</div>
		</div>
	);
}
