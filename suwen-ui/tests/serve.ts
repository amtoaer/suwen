import { Database } from 'bun:sqlite';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = mkdtempSync(join(tmpdir(), 'suwen-e2e-'));
const origin = 'http://127.0.0.1:14545';
const config = process.platform === 'darwin' ? join(home, 'Library/Application Support') : home;
mkdirSync(join(config, 'suwen'), { recursive: true });
writeFileSync(
	join(config, 'suwen/suwen.json'),
	JSON.stringify({
		host_url: origin,
		github_oauth: { client_id: 'e2e', client_secret: 'e2e' },
		jwt_secret: 'suwen-e2e-only',
		openai_api_key: '',
		openai_model: '',
		r2: { bucket_name: '', account_id: '', access_key_id: '', access_key_secret: '', prefix: '' }
	})
);
const backend = Bun.spawn([process.env.SUWEN_BIN || '../target/debug/suwen'], {
	env: {
		...process.env,
		HOME: home,
		XDG_CONFIG_HOME: home,
		UPLOAD_DIR: home,
		BACKEND_PORT: '14545',
		FRONTEND_ORIGIN: 'http://127.0.0.1:15545'
	},
	stdout: 'inherit',
	stderr: 'inherit'
});
let frontend: Bun.Subprocess | undefined;

function seed() {
	const db = new Database(join(config, 'suwen/suwen.db'), { readwrite: true });
	const images = ['#2f647d', '#de9352', '#8ab485'].map((color, i) => {
		writeFileSync(
			join(home, i + '.svg'),
			`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="${color}"/></svg>`
		);
		return `/uploads/${i}.svg`;
	});
	db.run("UPDATE user SET avatar_url='/uploads/0.svg'");
	db.run(
		"INSERT INTO user (id, github_id, username, display_name, avatar_url) VALUES (2, 42, 'github:42', 'linjiang', '/uploads/1.svg')"
	);
	db.run('UPDATE site SET related_links=?', [
		JSON.stringify([{ name: '示例站点', icon: images[2], url: 'https://example.org' }])
	]);
	const posts = [
		['first', '素文札记'],
		['second', '另一篇文章'],
		['empty', '没有封面的文章'],
		['walk', '山间小路'],
		['lake', '湖畔'],
		['pines', '松林'],
		['sunset', '日落'],
		['rain', '雨后'],
		['glow', '晚霞'],
		['sea', '海边'],
		['tree', '树下'],
		['city', '城里']
	];
	posts.forEach(([slug, title], i) => {
		const gallery = i >= 3;
		const tags = gallery ? [] : ['随笔 & C++'];
		const covers = i === 2 ? [] : images.slice(i % 3);
		const { lastInsertRowid: id } = db.run(
			'INSERT INTO content_metadata (slug,content_hash,cover_images,tags,content_type,published_at,view_count) VALUES (?,?,?,?,?,?,?)',
			[
				slug,
				slug,
				JSON.stringify(covers),
				JSON.stringify(tags),
				gallery ? 'gallery' : 'article',
				gallery ? `2025-04-${21 - i} 12:00:00` : `${2025 - i}-04-18 12:00:00`,
				i * 10
			]
		);
		for (const tag of tags) db.run('INSERT INTO content_metadata_tag VALUES (?,?)', [id, tag]);
		const sections =
			slug === 'second'
				? Array.from({ length: 15 }, (_, index) => ({
						level: 2,
						id: 'section-' + index,
						text: `第 ${index + 1} 节的桌面输入法和剪切板问题（已过时）`
					}))
				: [];
		const body = `<h2 id="起点">起点</h2><pre><a-k>let</a-k> x = 1; // ${slug}</pre>
			<p><img src="/uploads/1.svg" alt="插图" width="640" height="360"></p>
			${sections.map(({ id, text }) => `<h3 id="${id}">${text}</h3><p>段落</p>`).join('')}
			<h2 id="end">结尾</h2><p><a href="/articles/second">下一篇</a></p>`;
		db.run(
			'INSERT INTO content (content_metadata_id,title,original_text,rendered_html,toc,summary,intro) VALUES (?,?,?,?,?,?,?)',
			[
				id,
				title,
				'~~图文正文~~',
				gallery ? '<p><del>图文正文</del></p>' : body,
				JSON.stringify([
					{ level: 1, id: '起点', text: '起点' },
					...sections,
					{ level: 1, id: 'end', text: '结尾' }
				]),
				'这里是摘要。',
				'这是一段介绍。'
			]
		);
	});
	db.close();
}

function stop() {
	frontend?.kill();
	backend.kill();
}

async function waitForBackend() {
	for (let i = 0; i < 100; i++) {
		if (backend.exitCode !== null) throw new Error('Rust service exited');
		if (
			await fetch(origin + '/api/site').then(
				(r) => r.ok,
				() => false
			)
		)
			return;
		await Bun.sleep(100);
	}
	throw new Error('Rust service did not become ready in 10s');
}

process.on('SIGTERM', stop);
process.on('SIGINT', stop);
try {
	await waitForBackend();
	seed();
	frontend = Bun.spawn(['bun', 'dist/server/node.js'], {
		env: { ...process.env, HOST: '127.0.0.1', PORT: '15545', ORIGIN: origin },
		stdout: 'inherit',
		stderr: 'inherit'
	});
	await Promise.race([backend.exited, frontend.exited]);
} finally {
	stop();
	await Promise.all([backend.exited, frontend?.exited]);
	rmSync(home, { recursive: true, force: true });
}
