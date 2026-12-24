import { expect, test, type Page } from '@playwright/test';
import { createHmac } from 'node:crypto';

test.beforeEach(async ({ page }) => {
	// Rendering and interactions must work independently of external fonts.
	await page.route('https://**/*', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
});

test.afterEach(async ({ page }) => {
	expect(await page.pageErrors()).toEqual([]);
});

test('SSR includes the article, metadata and an isolated anonymous session without JS', async ({
	page,
	browser,
	baseURL
}) => {
	const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
	try {
		await page.goto('/');
		const reader = await context.newPage();
		await reader.route('https://**/*', (route) => route.abort());
		const result = await reader.goto('/articles/first');
		expect(result?.status()).toBe(200);
		await expect(reader).toHaveTitle('素文札记 - 晓风残月');
		await expect(reader.locator('meta[name="description"]')).toHaveAttribute(
			'content',
			'这是一段介绍。'
		);
		await expect(reader.locator('article a-k')).toHaveText('let');
		await expect(reader.getByText('这里是摘要。')).toBeVisible();
		const cookie = (await context.cookies()).find((c) => c.name === 'anonymous')!;
		expect(cookie.httpOnly).toBe(true);
		expect(cookie.sameSite).toBe('Lax');
		expect(await reader.content()).not.toContain(cookie.value);
		expect((await page.context().cookies()).find((c) => c.name === 'anonymous')?.value).not.toBe(
			cookie.value
		);
		expect((await reader.goto('/articles/missing'))?.status()).toBe(404);
		await expect(reader.getByText('页面未找到')).toBeVisible();
	} finally {
		await context.close();
	}
});

test('the same SSR post shows each visitor’s own like state', async ({ page, request }) => {
	await page.goto('/articles/empty');
	await page.getByRole('button', { name: '点赞', exact: true }).click();
	await expect(page.getByRole('button', { name: '取消点赞' })).toHaveText('1');
	const [mine, other] = await Promise.all([
		page.request.get('/articles/empty'),
		request.get('/articles/empty')
	]);
	expect(await mine.text()).toContain('aria-pressed="true"');
	expect(await other.text()).toContain('aria-pressed="false"');
	await page.reload();
	await page.getByRole('button', { name: '取消点赞' }).click();
	await expect(page.getByRole('button', { name: '点赞', exact: true })).toHaveText('0');
});

test('the article body appears once and survives hydration, navigation and back', async ({
	page
}) => {
	const reads: string[] = [];
	page.on('request', (req) => {
		if (new URL(req.url()).pathname === '/api/articles/first') reads.push(req.url());
	});
	const response = await page.goto('/articles/first');
	expect((await response!.text()).match(/x = 1;/g)).toHaveLength(1);
	const body = page.locator('.article-body');
	await expect(body.locator('img')).toHaveClass(/medium-zoom-image/);
	expect(reads).toHaveLength(0);
	await body.getByText('下一篇').click();
	await expect(page.locator('article h1')).toHaveText('另一篇文章');
	await expect(body).toContainText('second');
	await page.goBack();
	await expect(page.locator('article h1')).toHaveText('素文札记');
	await expect(body.locator('img')).toHaveClass(/medium-zoom-image/);
	await expect(body).toContainText('first');
});

test('sorting and tags preserve encoded names and work with browser history', async ({ page }) => {
	await page.goto('/');
	await page.locator('main article').first().getByText('随笔 & C++').click();
	await expect(page.locator('main h1')).toHaveText('随笔 & C++');
	await page.getByText('最热').click();
	await expect(page.locator('main h3').first()).toHaveText('没有封面的文章');
	await expect(page).toHaveURL(/sort=trending/);
	await page.goBack();
	await expect(page.locator('main h3').first()).toHaveText('素文札记');
	await page.locator('nav').getByText('归档').click();
	await expect(page.getByText('2025 年')).toBeVisible();
	await expect(page.locator('main time').first()).toHaveText('04/18');
	await expect(page.locator('main time').first()).toHaveAttribute('datetime', /^2025-04-18T/);
	await expect(page.getByText('随笔 & C++ (3)')).toBeHidden();
	await page.getByText('标签（1）').click();
	await expect(page.getByText('随笔 & C++ (3)')).toBeVisible();
	await page.getByText('另一篇文章').click();
	await expect(page.locator('article h1')).toHaveText('另一篇文章');
});

async function expectNoEntry(page: Page) {
	const active = await page.locator('main').evaluate((main) => {
		return (
			main.getAnimations().length +
			main.parentElement!.getAnimations().length +
			document.querySelector('footer')!.getAnimations().length
		);
	});
	expect(active).toBe(0);
	expect(await page.locator(':root:active-view-transition').count()).toBe(0);
}

test('desktop home fits eight photos and three cards, sorting keeps the reader in place', async ({
	page
}) => {
	await page.goto('/');
	const photos = page.locator('main a[href^="/shorts/"]');
	await expect(photos).toHaveCount(8);
	expect((await photos.first().boundingBox())!.y).toBe((await photos.last().boundingBox())!.y);
	const articles = page.locator('main article');
	await expect(articles.nth(2)).toBeInViewport({ ratio: 1 });
	expect((await articles.first().boundingBox())!.y).toBe((await articles.nth(2).boundingBox())!.y);

	await page.setViewportSize({ width: 1440, height: 640 });
	await page.evaluate(() => window.scrollTo({ top: 180, behavior: 'instant' }));
	const sort = page.getByRole('link', { name: '最热' });
	const before = (await sort.boundingBox())!.y;
	await sort.click();
	await expect(articles.first().getByRole('heading')).toHaveText('没有封面的文章');
	expect((await sort.boundingBox())!.y).toBe(before);
	await expectNoEntry(page);
	await page.goBack();
	await expect(articles.first().getByRole('heading')).toHaveText('素文札记');
});

test('the header keeps compact tabs at both avatar sizes', async ({ page }) => {
	await page.goto('/');
	const avatar = page.getByRole('banner').getByRole('link', { name: '首页' });
	const tabs = page.getByRole('navigation', { name: '站点导航' });
	const tab = tabs.getByRole('link').first();
	for (const [width, size, gap] of [
		[1440, 120, 32],
		[390, 80, 24]
	]) {
		await page.setViewportSize({ width, height: 900 });
		await expect(avatar).toHaveCSS('width', `${size}px`);
		await expect(tab).toHaveCSS('font-size', '14px');
		await expect(tab).toHaveCSS('height', '40px');
		await expect(tab.locator('..')).toHaveCSS('column-gap', `${gap}px`);
		await expect(tabs.getByTitle(/^匿名用户-/)).toBeVisible();
		await expect(tabs.getByText(/^匿名用户-/)).toHaveCSS(
			'position',
			width === 390 ? 'absolute' : 'static'
		);
	}
});

// Keep the real start and callback endpoints. Replace only the trip to GitHub.
async function mockGitHubError(page: Page, path: string, error: string) {
	await page.route(
		'**/api/auth/github?*',
		async (route) => {
			expect(new URL(route.request().url()).searchParams.get('return_to')).toBe(path);
			const start = await route.fetch({ maxRedirects: 0 });
			const authorize = new URL(start.headers().location);
			expect(authorize.origin).toBe('https://github.com');
			const callback = new URL(authorize.searchParams.get('redirect_uri')!);
			callback.searchParams.set('state', authorize.searchParams.get('state')!);
			callback.searchParams.set('error', error);
			await route.fulfill({
				response: start,
				headers: { ...start.headers(), location: callback.href }
			});
		},
		{ times: 1 }
	);
}

test('the account menu explains registration and returns to the current page on cancel', async ({
	page
}) => {
	const path = '/articles/first?from=a%26b#comments';
	await page.goto(path);
	const trigger = page.getByRole('button', { name: /^账号菜单，匿名用户-/ });
	const name = await trigger.getAttribute('aria-label');
	const login = page.getByRole('button', { name: 'GitHub 登录' });
	await expect(login).toBeHidden();
	await trigger.press('Enter');
	await page.keyboard.press('Tab');
	await expect(login).toBeFocused();
	await expect(login).toHaveAccessibleDescription(
		/首次注册.*匿名点赞和评论.*旧评论.*GitHub 用户名和头像/
	);
	await page.keyboard.press('Escape');
	await expect(trigger).toBeFocused();
	await expect(login).toBeHidden();

	await page.setViewportSize({ width: 320, height: 640 });
	await trigger.click();
	await expect(page.getByRole('group', { name: '账号操作' })).toBeInViewport({ ratio: 1 });
	await page.locator('header').click();
	await expect(trigger).toHaveAttribute('aria-expanded', 'false');

	await mockGitHubError(page, path, 'access_denied');
	await trigger.click();
	const callback = page.waitForResponse('**/api/auth/github/callback?*');
	await login.click();
	expect((await callback).status()).toBe(303);
	await expect(page).toHaveURL(path);
	await expect(trigger).toHaveAccessibleName(name!);
	await expect(trigger).toHaveAttribute('aria-expanded', 'false');
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a GitHub error offers a retry on the original page including its anchor', async ({
	page
}) => {
	const path = '/articles/first?from=a%26b#comments';
	await page.setViewportSize({ width: 320, height: 640 });
	await page.goto(path);
	const editor = page.getByPlaceholder('写下你的评论');
	await editor.fill('登录前写下的内容');
	await mockGitHubError(page, path, 'temporarily_unavailable');
	await page.getByRole('button', { name: /^账号菜单/ }).click();
	await page.getByRole('button', { name: 'GitHub 登录' }).click();
	const notice = page.getByRole('alert');
	await expect(notice).toContainText('GitHub 登录失败');
	await expect(notice).toBeInViewport({ ratio: 1 });
	await expect(page).toHaveURL(path);
	await expect(editor).toHaveValue('登录前写下的内容');
	await mockGitHubError(page, path, 'access_denied');
	await notice.getByRole('button', { name: '重新登录' }).click();
	await expect(notice).toHaveCount(0);
	await expect(page).toHaveURL(path);
	await expect(editor).toHaveValue('登录前写下的内容');
});

test('an expired login shows a dismissible notice only once', async ({ page }) => {
	await page.goto('/api/auth/github/callback?state=old&code=unused');
	await expect(page.getByRole('alert')).toContainText('登录请求已失效');
	await expect(page).toHaveURL('/');
	await page.getByRole('button', { name: '关闭登录提示' }).click();
	await expect(page.getByRole('alert')).toHaveCount(0);
	await page.reload();
	await expect(page.getByRole('alert')).toHaveCount(0);
	await page.goto('/api/auth/github/callback?state=old');
	await expect(page.getByRole('alert')).toBeVisible();
	await page.getByText('素文札记').click();
	await expect(page.locator('article h1')).toHaveText('素文札记');
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('an old callback after another tab signed in keeps that account without a warning', async ({
	page,
	baseURL
}) => {
	await signIn(page, baseURL!);
	await page.goto('/api/auth/github/callback?state=old&code=unused');
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('button', { name: '账号菜单，linjiang' })).toBeVisible();
	await expect(page.getByRole('alert')).toHaveCount(0);
});

async function signIn(page: Page, baseURL: string) {
	// Create a session for the GitHub fixture in the isolated test server.
	const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url');
	const payload = encode({ id: 2, exp: Math.floor(Date.now() / 1000) + 300 });
	const token = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + payload;
	const signature = createHmac('sha256', 'suwen-e2e-only').update(token).digest('base64url');
	await page
		.context()
		.addCookies([{ name: 'jwt', value: token + '.' + signature, url: baseURL, httpOnly: true }]);
}

test('GitHub logout retries on failure and restores the anonymous session and likes', async ({
	page,
	baseURL
}) => {
	await page.goto('/articles/empty');
	const trigger = page.getByRole('button', { name: /^账号菜单/ });
	const anonymous = await trigger.getAttribute('aria-label');
	await signIn(page, baseURL!);
	await page.reload();
	await expect(trigger).toHaveAccessibleName('账号菜单，linjiang');
	await expect(trigger.locator('img')).toHaveAttribute('src', '/uploads/1.svg');
	await page.getByRole('button', { name: '点赞', exact: true }).click();
	await expect(page.getByRole('button', { name: '取消点赞' })).toBeVisible();
	await trigger.click();
	const panel = page.getByRole('group', { name: '账号操作' });
	await expect(panel.getByText('linjiang')).toBeHidden();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(panel.getByText('linjiang')).toBeVisible();
	const logout = panel.getByRole('button', { name: '登出' });
	await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 503 }), { times: 1 });
	await logout.click();
	await expect(panel.getByRole('alert')).toHaveText('登出失败，请重试。');
	await logout.click();
	await expect(trigger).toHaveAccessibleName(anonymous!);
	await expect(page.getByRole('button', { name: '点赞', exact: true })).toBeVisible();
	await trigger.click();
	await expect(panel.getByRole('button', { name: 'GitHub 登录' })).toBeEnabled();
});

test('an expired session can post a comment as a new visitor without reloading', async ({
	page,
	baseURL
}) => {
	await signIn(page, baseURL!);
	await page.request.post('/api/articles/empty/likes', { data: { like: true } });
	await page.goto('/articles/empty');
	await expect(page.getByRole('button', { name: '账号菜单，linjiang' })).toBeVisible();
	await expect(page.getByRole('button', { name: '取消点赞' })).toBeVisible();
	const editor = page.getByPlaceholder('写下你的评论');
	await editor.fill('登录过期时的留言');
	await page.context().clearCookies({ name: 'jwt' });
	const statuses: number[] = [];
	page.on('response', (response) => {
		if (response.url().endsWith('/comments') && response.request().method() === 'POST')
			statuses.push(response.status());
	});
	await page.getByRole('button', { name: '提交' }).click();
	await expect(page.getByText('登录过期时的留言')).toHaveCount(1);
	await expect(editor).toHaveValue('');
	await expect(page.getByRole('button', { name: '删除' })).toBeVisible();
	await expect(page.getByRole('button', { name: /^账号菜单，匿名用户-/ })).toBeVisible();
	await expect(page.getByRole('button', { name: '点赞', exact: true })).toBeVisible();
	expect(statuses).toEqual([401, 200]);
});

test('a like after session expiry belongs to the new visitor', async ({ page, baseURL }) => {
	await signIn(page, baseURL!);
	await page.goto('/articles/second');
	await page.context().clearCookies({ name: 'jwt' });
	await page.getByRole('button', { name: '点赞', exact: true }).click();
	await expect(page.getByRole('button', { name: '取消点赞' })).toHaveText('1');
	await expect(page.getByRole('button', { name: /^账号菜单，匿名用户-/ })).toBeVisible();
	await page.reload();
	await page.getByRole('button', { name: '取消点赞' }).click();
	await expect(page.getByRole('button', { name: '点赞', exact: true })).toHaveText('0');
});

test('a second 401 stops the retry and keeps the comment draft', async ({ page }) => {
	await page.goto('/articles/empty');
	let attempts = 0;
	await page.route('**/api/articles/empty/comments', (route) => {
		attempts++;
		return route.fulfill({ status: 401 });
	});
	const editor = page.getByPlaceholder('写下你的评论');
	await editor.fill('未发送的草稿');
	await page.getByRole('button', { name: '提交' }).click();
	await expect(page.getByText(/评论提交失败/)).toBeVisible();
	await expect(editor).toHaveValue('未发送的草稿');
	expect(attempts).toBe(2);
});

test('list headings and actions align on phones and desktops', async ({ page }) => {
	for (const [path, titles] of [
		['/', ['图文', '文章']],
		['/shorts', ['图文']],
		['/archives', ['归档']],
		['/tags/' + encodeURIComponent('随笔 & C++'), ['随笔 & C++']]
	] as const) {
		await page.goto(path);
		const headings = page.locator('main .section-heading');
		await expect(headings).toHaveText([...titles]);
		for (const width of [390, 1440]) {
			await page.setViewportSize({ width, height: 900 });
			for (const heading of await headings.all()) {
				const row = heading.locator('..');
				await expect(row).toHaveCSS('height', '40px');
				await expect(heading).toHaveCSS('font-size', width === 390 ? '18px' : '20px');
				const action = row.locator('.section-action').last();
				await expect(action).toHaveCSS('font-size', '14px');
				const left = (await heading.boundingBox())!;
				const right = (await action.boundingBox())!;
				expect(right.y + right.height / 2).toBe(left.y + left.height / 2);
				if (path === '/archives') {
					await action.click();
					expect(await action.boundingBox()).toEqual(right);
					expect((await page.locator('details a').first().boundingBox())!.x).toBe(left.x);
					await action.click();
				}
			}
		}
	}
});

test('the first keyboard shortcut skips straight to articles', async ({ page }) => {
	await page.goto('/');
	await page.keyboard.press('Tab');
	await expect(page.getByText('跳到文章')).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.locator('#posts')).toBeFocused();
});

test('the sidebar wraps long headings and scrolls independently to the active section', async ({
	page
}) => {
	await page.setViewportSize({ width: 1280, height: 500 });
	await page.goto('/articles/second');
	const nav = page.locator('aside nav');
	const entry = nav.locator('a[href="#section-12"]');
	await expect(entry).toHaveText(/（已过时）$/);
	await expect(page.locator('.article-body')).toHaveCSS('width', '896px');
	await expect(nav).toHaveCSS('width', '136px');
	expect((await entry.boundingBox())!.height).toBeGreaterThan(40);
	await expect(entry).not.toBeInViewport();
	const heading = page.locator('.article-body #section-12');
	await heading.evaluate((node) => node.scrollIntoView({ behavior: 'instant' }));
	await expect(entry).toHaveAttribute('aria-current', 'location');
	await expect(entry).toBeInViewport({ ratio: 0.98 });
	expect(await nav.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
	expect((await heading.boundingBox())!.y).toBeCloseTo(16, 0);

	await page.addStyleTag({ content: 'html { font-size: 32px }' });
	await expect(nav).toBeHidden();
	await expect(page.locator('summary')).toHaveText('文章目录');
	await expect(page.locator('summary')).toBeVisible();
	expect((await page.getByLabel('跳转到评论').boundingBox())!.x).toBeGreaterThanOrEqual(0);
});

test('preloaded pages appear immediately without a transition or progress flash', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 820 });
	await page.goto('/');
	await page.evaluate(() => window.scrollTo(0, 1));
	const progress = page.getByRole('progressbar');
	const first = page.getByText('素文札记');
	await Promise.all([page.waitForResponse('**/api/articles/first'), first.hover()]);
	await expect(progress).toBeHidden();
	expect(await page.evaluate(() => window.scrollY)).toBe(1);

	await first.click();
	await expect(page.locator('article h1')).toHaveText('素文札记');
	await expectNoEntry(page);
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
	expect(await progress.isVisible()).toBe(false);

	await page.getByRole('link', { name: '结尾' }).click();
	await expect(page).toHaveURL(/#end$/);
	await expectNoEntry(page);
	expect(await progress.isVisible()).toBe(false);
	await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth');
	await expect(page.locator('#end')).toBeInViewport();
});

test('jumping straight to comments scrolls smoothly and opening the next article resets scroll', async ({
	page
}) => {
	await page.goto('/articles/first');
	await page.getByLabel('跳转到评论').click();
	await expect(page.locator('#comments:target')).toBeInViewport();
	await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth');
	await expect(page.getByPlaceholder('写下你的评论')).toBeInViewport();

	await page.getByText('下一篇').click();
	await expect(page.locator('article h1')).toHaveText('另一篇文章');
	await expectNoEntry(page);
	await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

async function openSlowArchives(page: Page) {
	await page.goto('/');
	const response = Promise.withResolvers<void>();
	await page.route('**/api/archives', async (route) => {
		await response.promise;
		await route.continue();
	});
	await page.getByRole('link', { name: '归档' }).click();
	await expect(page.getByRole('progressbar')).toBeVisible();
	await expectNoEntry(page);
	await expect(page.getByText('素文札记')).toBeVisible();
	return response.resolve;
}

test('only the progress bar fades when a slow page finishes loading', async ({ page }) => {
	const release = await openSlowArchives(page);
	const header = await page.locator('header').elementHandle();
	release();
	await expect(page.getByText('2025 年')).toBeVisible();
	await expectNoEntry(page);
	const progress = page.getByRole('progressbar');
	await page.waitForFunction(() => {
		const bar = document.querySelector('[role="progressbar"]')!;
		const opacity = Number(getComputedStyle(bar).opacity);
		return opacity > 0 && opacity < 1;
	});
	await expect(progress).toBeHidden();
	expect(await header!.evaluate((el) => el === document.querySelector('header'))).toBe(true);
});

test('scrolling past the header during loading still switches pages without animation', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 560 });
	const release = await openSlowArchives(page);
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	await expect(page.getByRole('navigation', { name: '站点导航' })).not.toBeInViewport();
	release();
	await expect(page.getByText('2025 年')).toBeVisible();
	await expectNoEntry(page);
	expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('reduced motion keeps a static progress bar only while the page is pending', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const release = await openSlowArchives(page);
	const progress = page.getByRole('progressbar');
	await expect(progress).toHaveCSS('animation-name', 'none');
	release();
	await expect(page.getByText('2025 年')).toBeVisible();
	await expectNoEntry(page);
	expect(await progress.isVisible()).toBe(false);
});

test('preloading, anchors and zoom leave the view count alone, slug navigation resets state', async ({
	page
}) => {
	const views: string[] = [];
	page.on('request', (req) => {
		if (req.url().endsWith('/views')) views.push(new URL(req.url()).pathname);
	});
	await page.goto('/');
	await page.evaluate(() => {
		document.documentElement.dataset.session = 'here';
	});
	const first = page.getByText('素文札记');
	const preloaded = page.waitForResponse('**/api/articles/first');
	await first.hover();
	await preloaded;
	expect(views).toHaveLength(0);
	await first.click();
	await expect(page.locator('article h1')).toHaveText('素文札记');
	await page.getByRole('navigation', { name: '文章目录' }).getByText('起点').click();
	await expect(page.locator('aside [aria-current="location"]')).toHaveText('起点');
	const image = page.locator('.article-body img');
	await expect(image).toHaveClass(/medium-zoom-image/);
	await image.click();
	await expect(page.locator('body > .medium-zoom-image--opened')).toBeVisible();
	await page.waitForFunction(
		() => !document.getAnimations().some((a) => a.playState === 'running')
	);
	await page.keyboard.press('Escape');
	await expect(page.locator('.medium-zoom-overlay')).toHaveCount(0);
	await page.getByRole('button', { name: '点赞' }).click();
	await expect(page.getByRole('button', { name: '取消点赞' })).toHaveText('1');
	await page.getByText('下一篇').click();
	await expect(page.locator('article h1')).toHaveText('另一篇文章');
	await expect(page.getByRole('button', { name: '点赞' })).toHaveText('0');
	await page.goBack();
	await expect(page.getByRole('button', { name: '取消点赞' })).toHaveText('1');
	await page.getByRole('button', { name: '取消点赞' }).click();
	await expect(page.getByRole('button', { name: '点赞' })).toHaveText('0');
	await expect(page.locator('html')).toHaveAttribute('data-session', 'here');
	expect(views).toEqual(['first', 'second', 'first'].map((slug) => `/api/articles/${slug}/views`));
});

test('comment drafts follow each article through back, forward and reload', async ({ page }) => {
	await page.goto('/articles/first');
	const editor = page.getByPlaceholder('写下你的评论');
	await editor.fill('第一篇\n还没有写完');
	await page.getByText('下一篇').click();
	await expect(page.locator('article h1')).toHaveText('另一篇文章');
	await expect(editor).toHaveValue('');
	await editor.fill('第二篇的草稿');
	await page.goBack();
	await expect(editor).toHaveValue('第一篇\n还没有写完');
	await page.goForward();
	await expect(editor).toHaveValue('第二篇的草稿');
	await editor.clear();
	await page.reload();
	await expect(editor).toHaveValue('');
	await page.goto('/articles/first?from=home#comments');
	await expect(editor).toHaveValue('第一篇\n还没有写完');
});

test('comment editing still works when session storage is unavailable', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(window, 'sessionStorage', {
			get() {
				throw new DOMException('Storage disabled', 'SecurityError');
			}
		});
	});
	await page.goto('/articles/second');
	const editor = page.getByPlaceholder('写下你的评论');
	await editor.fill('无需存储权限');
	await page.getByRole('button', { name: '提交' }).click();
	await expect(page.getByText('无需存储权限')).toBeVisible();
	await expect(editor).toHaveValue('');
});

test('a new visitor can publish, reply, reload and soft-delete both entries', async ({ page }) => {
	await page.goto('/articles/first');
	const editor = page.getByPlaceholder('写下你的评论');
	await editor.fill('我的留言');
	await page.getByRole('button', { name: '提交' }).click();
	await expect(page.getByText('我的留言')).toBeVisible();
	await expect(page.getByText('删除')).toBeVisible();
	await page.reload();
	await expect(editor).toHaveValue('');
	await editor.fill('另一条未提交的留言');
	await page.getByRole('button', { name: '回复 0' }).click();
	const reply = page.getByPlaceholder(/^回复 /);
	await reply.fill('我的回复');
	await page.getByText('取消', { exact: true }).click();
	await page.reload();
	await expect(reply).toHaveCount(0);
	await page.getByRole('button', { name: '回复 0' }).click();
	await expect(reply).toHaveValue('我的回复');
	await page.reload();
	await expect(reply).toHaveValue('我的回复');
	await expect(editor).toHaveValue('另一条未提交的留言');
	await page.getByRole('button', { name: '提交' }).last().click();
	await expect(page.getByText('我的回复')).toBeVisible();
	await page.reload();
	await expect(editor).toHaveValue('另一条未提交的留言');
	await page.getByRole('button', { name: '回复 1' }).click();
	await expect(reply).toHaveValue('');
	await expect(page.getByRole('button', { name: '删除' })).toHaveCount(2);
	page.on('dialog', (dialog) => dialog.accept());
	await page.getByRole('button', { name: '删除' }).last().click();
	await expect(page.getByText('该回复已删除')).toBeVisible();
	await page.getByRole('button', { name: '删除' }).click();
	await expect(page.getByText('该评论已删除')).toBeVisible();
	await expect(page.getByRole('button', { name: '删除' })).toHaveCount(0);
});

test('comments can fail and recover independently of the article', async ({ page }) => {
	await page.route('**/api/articles/first/comments', (route) => route.fulfill({ status: 503 }));
	await page.goto('/');
	await page.getByText('素文札记').click();
	await expect(page.locator('article h1')).toHaveText('素文札记');
	await expect(page.getByText('重新加载')).toBeVisible();
	await page.unroute('**/api/articles/first/comments');
	await page.getByText('重新加载').click();
	await expect(page.getByText('重新加载')).toHaveCount(0);
});

test('opening a gallery from home shows the full images without reloading', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('link', { name: '山间小路' }).click();
	await expect(page).toHaveURL(/\/shorts\/walk$/);
	const gallery = page.getByRole('group', { name: '山间小路' });
	const image = gallery.locator('[aria-hidden="false"] img');
	await expect(image).toBeVisible();
	await expect(image).toHaveJSProperty('naturalWidth', 640);
	await gallery.hover();
	await gallery.getByRole('button', { name: '下一张' }).click();
	await expect(image).toHaveAttribute('src', '/uploads/1.svg');
	await expect(image).toHaveJSProperty('naturalWidth', 640);
});

test('gallery buttons stay on the list and the detail view supports keyboard navigation', async ({
	page
}) => {
	await page.goto('/shorts');
	const gallery = page.getByRole('group', { name: '山间小路' });
	await expect(page.getByText('最多评论')).toHaveCount(0);
	await expect(page.locator('main article p').first()).toHaveText('图文正文');
	await expect(gallery.getByRole('button', { name: '下一张' })).toHaveCSS('opacity', '0');
	await gallery.hover();
	await expect(gallery.getByRole('button', { name: '下一张' })).toHaveCSS('opacity', '1');
	await gallery.getByRole('button', { name: '下一张' }).click();
	await expect(gallery.locator('[aria-live]')).toContainText('第 2 张');
	await expect(gallery.getByText('2 / 3')).toBeVisible();
	await expect(page).toHaveURL(/\/shorts$/);
	await page.getByText('山间小路', { exact: true }).click();
	await expect(page).toHaveURL(/\/shorts\/walk\?image=2$/);
	await expect(page.locator('.site-tab[aria-current="location"]')).toHaveText('图文');
	await expect(page.getByText('图文正文')).toBeVisible();
	await expect(gallery.locator('[aria-hidden="false"] img')).toHaveAttribute(
		'src',
		'/uploads/1.svg'
	);
	await gallery.getByRole('button', { name: '上一张' }).press('ArrowLeft');
	await expect(gallery.locator('[aria-live]')).toContainText('第 1 张');
});

test('keyboard navigation keeps a single gallery link focused and opens the selected photo', async ({
	page
}) => {
	await page.goto('/shorts?sort=top-comments');
	await expect(page.locator('main nav [aria-current]')).toHaveText('最新');
	const gallery = page.getByRole('group', { name: '山间小路' });
	const link = gallery.getByRole('link');
	await link.focus();
	await page.keyboard.press('ArrowLeft');
	await expect(link).toBeFocused();
	await expect(link).toHaveAttribute('href', '/shorts/walk?image=3');
	await expect(gallery.getByRole('button', { name: '上一张' })).toHaveCSS('opacity', '1');
	await page.keyboard.press('Tab');
	await expect(gallery.getByRole('button', { name: '上一张' })).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/shorts\/walk\?image=3$/);
	await expect(gallery.getByText('3 / 3')).toBeVisible();
	await page.reload();
	await expect(gallery.locator('[aria-hidden="false"] img')).toHaveAttribute(
		'src',
		'/uploads/2.svg'
	);
	await page.goto('/shorts/walk?image=99');
	await expect(gallery.getByText('1 / 3')).toBeVisible();
});

test.describe('mobile', () => {
	test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

	async function swipe(page: Page, points: { x: number; y: number }[]) {
		const cdp = await page.context().newCDPSession(page);
		for (const [i, point] of points.entries()) {
			await cdp.send('Input.dispatchTouchEvent', {
				type: i === 0 ? 'touchStart' : 'touchMove',
				touchPoints: [point]
			});
		}
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await cdp.detach();
	}

	test('home keeps one gallery row above the sortable article list', async ({ page }) => {
		await page.goto('/');
		const gallery = page.locator('main a[href^="/shorts/"]:visible');
		await expect(gallery).toHaveCount(4);
		expect((await gallery.first().boundingBox())!.y).toBe((await gallery.last().boundingBox())!.y);
		await expect(page.getByRole('link', { name: '全部', exact: true })).toHaveAttribute(
			'href',
			'/shorts'
		);
		await expect(page.locator('main h2')).toHaveText(['图文', '文章']);
		await expect(page.locator('footer')).not.toContainText('开发进度');

		const first = page.locator('main article').first();
		const title = first.getByRole('heading');
		await expect(title).toBeInViewport();
		const cover = (await first.getByRole('img').boundingBox())!;
		const heading = (await title.boundingBox())!;
		expect(cover.x).toBeGreaterThan(heading.x + heading.width);
		await page.getByRole('link', { name: '最热' }).tap();
		await expect(title).toHaveText('没有封面的文章');
		await expect(first.getByRole('img')).toHaveCount(0);
		await page.goBack();
		await expect(title).toHaveText('素文札记');
		await page.touchscreen.tap(cover.x + cover.width / 2, cover.y + cover.height / 2);
		await expect(page.locator('article h1')).toHaveText('素文札记');
	});

	test('the summary opens in place and keeps the label color and contents button fixed', async ({
		page
	}) => {
		await page.goto('/articles/first');
		const summary = page.getByRole('button', { name: '文章摘要', exact: true });
		const text = page.getByText('这里是摘要。');
		const contents = page.getByRole('button', { name: '打开文章目录' });
		await expect(contents).toBeInViewport();
		await expect(summary).toHaveAttribute('aria-expanded', 'false');
		await expect(summary.getByText('展开')).toBeVisible();
		await expect(text).toBeHidden();
		const position = await contents.boundingBox();
		const color = await summary.evaluate((el) => getComputedStyle(el).color);
		await summary.getByText('展开').tap();
		await expect(summary).toHaveAttribute('aria-expanded', 'true');
		await expect(summary.getByText('收起')).toBeVisible();
		await expect(text).toBeInViewport();
		await expect(summary).toHaveCSS('color', color);
		expect(await contents.boundingBox()).toEqual(position);
		await summary.locator('[data-icon="chevronDown"]').tap();
		await expect(summary.getByText('展开')).toBeVisible();
		await expect(text).toBeHidden();
		await expect(summary).toHaveCSS('color', color);
	});

	test('the contents sheet tracks the current heading and yields to comments', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 540 });
		await page.goto('/articles/first');
		const trigger = page.getByRole('button', { name: '打开文章目录' });
		const sheet = page.getByRole('dialog', { name: '文章目录' });
		await trigger.tap();
		await sheet.getByRole('link', { name: '起点' }).tap();
		await expect(sheet).toBeHidden();
		await expect(page.locator('.article-body h2:target')).toHaveText('起点');
		await trigger.tap();
		await expect(sheet.getByRole('link', { name: '起点' })).toHaveAttribute(
			'aria-current',
			'location'
		);
		await page.keyboard.press('Escape');
		await expect(trigger).toBeFocused();
		await page.getByLabel('跳转到评论').tap();
		await expect(page.getByPlaceholder('写下你的评论')).toBeInViewport();
		await expect(trigger).toBeHidden();
		await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
		await expect(trigger).toBeInViewport();
	});

	test('a single photo uses its own aspect ratio', async ({ page }) => {
		await page.goto('/shorts/pines');
		const gallery = page.getByRole('group', { name: '松林' });
		const box = (await gallery.boundingBox())!;
		expect(box.height).toBeCloseTo((box.width * 360) / 640, 0);
		expect(box.height).toBeLessThanOrEqual(844 * 0.4);
	});

	test('swiping between landscape and portrait photos keeps the story in place', async ({
		page
	}) => {
		await page.route('**/uploads/1.svg', (route) =>
			route.fulfill({
				contentType: 'image/svg+xml',
				body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="800"></svg>'
			})
		);
		await page.goto('/shorts/walk');
		const gallery = page.getByRole('group', { name: '山间小路' });
		await expect(gallery.getByRole('button', { name: '下一张' })).toHaveCSS('opacity', '1');
		const photo = gallery.locator('[aria-hidden="false"] img');
		await expect(photo).toHaveJSProperty('naturalHeight', 360);
		const title = page.locator('article h1');
		const before = (await title.boundingBox())!.y;
		const box = (await gallery.boundingBox())!;
		const y = box.y + box.height / 3;
		await swipe(
			page,
			[310, 260, 205, 160, 110, 60].map((x) => ({ x, y }))
		);
		await expect(gallery.locator('[aria-live]')).toContainText('第 2 张');
		await expect(photo).toHaveJSProperty('naturalHeight', 800);
		expect((await gallery.boundingBox())!.height).toBe(box.height);
		expect((await title.boundingBox())!.y).toBe(before);
	});

	test('touch gestures and article controls fit the viewport', async ({ page }) => {
		await page.goto('/articles/first');
		const trigger = page.getByRole('button', { name: '打开文章目录' });
		const sheet = page.getByRole('dialog', { name: '文章目录' });
		await trigger.tap();
		await expect(sheet).toBeInViewport({ ratio: 1 });
		const top = (await sheet.boundingBox())!.y;
		await swipe(
			page,
			[12, 30, 60, 100].map((dy) => ({ x: 195, y: top + dy }))
		);
		await expect(sheet).toBeHidden();
		// The first tap after a fast swipe should reopen the sheet.
		await trigger.tap();
		await sheet.getByRole('button', { name: '关闭目录' }).tap();
		await expect(page.getByRole('button', { name: '点赞' })).toBeVisible();
		await page.getByLabel('跳转到评论').tap();
		await expect(page.getByPlaceholder('写下你的评论')).toBeInViewport();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			390
		);
	});
});

test('SSR keeps concurrent visitors separate and home omits detail-only text', async ({
	request
}) => {
	const readers = ['111111', '222222', '333333', '444444'];
	await Promise.all(
		readers.map(async (suffix) => {
			const response = await request.get('/', {
				headers: { cookie: 'anonymous=' + suffix.padStart(32, '0') }
			});
			expect(response.status()).toBe(200);
			expect(response.headers()['cache-control']).toContain('private');
			const html = await response.text();
			expect(html).toContain('匿名用户-' + suffix);
			for (const other of readers)
				if (other !== suffix) expect(html).not.toContain('匿名用户-' + other);
			expect(html).not.toContain('图文正文');
			expect(html).not.toContain('这里是摘要。');
		})
	);
});

test('failed writes keep the draft and do not change the like count', async ({ page }) => {
	await page.goto('/articles/second');
	await page.route('**/api/articles/second/likes', (route) => route.fulfill({ status: 503 }));
	await page.getByRole('button', { name: '点赞', exact: true }).click();
	await expect(page.getByText('点赞失败，请重试')).toBeVisible();
	await expect(page.getByRole('button', { name: '点赞', exact: true })).toHaveText('0');
	await page.route('**/api/articles/second/comments', (route) => route.fulfill({ status: 503 }));
	const editor = page.getByPlaceholder('写下你的评论');
	await editor.fill('保留草稿');
	await page.getByRole('button', { name: '提交' }).click();
	await expect(page.getByText(/评论提交失败/)).toBeVisible();
	await expect(editor).toHaveValue('保留草稿');
	await page.reload();
	await expect(editor).toHaveValue('保留草稿');
});

test('the Rust gateway serves the feed, sitemap and hashed frontend styles', async ({
	request,
	page
}) => {
	expect((await request.get('/feed')).headers()['content-type']).toContain('xml');
	expect((await request.get('/sitemap.xml')).headers()['content-type']).toContain('xml');
	await page.goto('/');
	const href = await page
		.locator('link[rel="stylesheet"][href^="/assets/"]')
		.first()
		.getAttribute('href');
	const style = await request.get(href!);
	expect(style.headers()['content-type']).toContain('text/css');
	expect(style.headers()['cache-control']).toContain('immutable');
	await expect(page.locator('[data-icon="rss"]')).toHaveCSS('mask-image', /url\(/);
	await expect(page.getByRole('button', { name: '通知' })).toBeDisabled();
	await expect(page.locator('[data-icon="circlePlus"], [data-icon="languages"]')).toHaveCount(0);
	await expect(page.getByRole('link', { name: '示例站点' })).toHaveCount(2);
});
