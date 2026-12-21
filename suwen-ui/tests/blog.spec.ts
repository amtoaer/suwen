import { expect, test } from '@playwright/test';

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
	await expect(page.getByText('随笔 & C++ (3)')).toBeVisible();
	await page.getByText('另一篇文章').click();
	await expect(page.locator('article h1')).toHaveText('另一篇文章');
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

test('a new visitor can publish, reply, reload and soft-delete both entries', async ({ page }) => {
	await page.goto('/articles/first');
	const editor = page.getByPlaceholder('写下你的评论');
	await editor.fill('我的留言');
	await page.getByRole('button', { name: '提交' }).click();
	await expect(page.getByText('我的留言')).toBeVisible();
	await expect(page.getByText('删除')).toBeVisible();
	await page.getByRole('button', { name: '回复 0' }).click();
	const reply = page.getByPlaceholder(/^回复 /);
	await reply.fill('我的回复');
	await page.getByText('取消', { exact: true }).click();
	await page.getByRole('button', { name: '回复 0' }).click();
	await expect(reply).toHaveValue('我的回复');
	await page.getByRole('button', { name: '提交' }).last().click();
	await expect(page.getByText('我的回复')).toBeVisible();
	await page.reload();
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

test('gallery buttons stay on the list and the detail view supports keyboard navigation', async ({
	page
}) => {
	await page.goto('/shorts');
	const gallery = page.getByRole('group', { name: '山间小路' });
	await gallery.getByRole('button', { name: '下一张' }).click();
	await expect(gallery.locator('[aria-live]')).toContainText('第 2 张');
	await expect(page).toHaveURL(/\/shorts$/);
	await page.getByText('山间小路', { exact: true }).click();
	await expect(page.getByText('图文正文')).toBeVisible();
	await gallery.getByRole('button', { name: '上一张' }).press('ArrowLeft');
	await expect(gallery.locator('[aria-live]')).toContainText('第 3 张');
});

test.describe('mobile', () => {
	test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

	test('touch gestures and article controls fit the viewport', async ({ page }) => {
		await page.goto('/shorts/walk');
		await expect(page.locator('[data-icon="circlePlus"]')).toBeHidden();
		const gallery = page.getByRole('group', { name: '山间小路' });
		const box = (await gallery.boundingBox())!;
		expect(box.height).toBeCloseTo(844 * 0.4, 0);
		const cdp = await page.context().newCDPSession(page);
		const y = box.y + box.height / 3;
		for (const x of [310, 260, 205, 160, 110, 60, 0]) {
			await cdp.send('Input.dispatchTouchEvent', {
				type: !x ? 'touchEnd' : x === 310 ? 'touchStart' : 'touchMove',
				touchPoints: x ? [{ x, y }] : []
			});
		}
		await expect(gallery.locator('[aria-live]')).toContainText('第 2 张');
		await page.goto('/articles/first');
		await page.getByText('文章目录').tap();
		await page.getByRole('navigation', { name: '文章目录' }).getByText('起点').tap();
		await expect(page.locator('details')).not.toHaveAttribute('open');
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
	await expect(page.locator('[data-icon="circlePlus"]')).toBeVisible();
	await expect(page.getByRole('link', { name: '示例站点' })).toHaveCount(2);
});
