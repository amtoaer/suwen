import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = mkdtempSync(join(tmpdir(), 'suwen-e2e-'));
const origin = 'http://127.0.0.1:14545';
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
	const config = process.platform === 'darwin' ? join(home, 'Library/Application Support') : home;
	const db = new Database(join(config, 'suwen/suwen.db'), { readwrite: true });
	const images = ['#2f647d', '#de9352', '#8ab485'].map((color, i) => {
		writeFileSync(
			join(home, i + '.svg'),
			`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="${color}"/></svg>`
		);
		return `/uploads/${i}.svg`;
	});
	db.run("UPDATE user SET avatar_url='/uploads/0.svg'");
	db.run('UPDATE site SET related_links=?', [
		JSON.stringify([{ name: '示例站点', icon: images[2], url: 'https://example.org' }])
	]);
	const titles = ['素文札记', '另一篇文章', '没有封面的文章', '山间小路', '湖畔'];
	titles.forEach((title, i) => {
		const gallery = i >= 3;
		const slug = ['first', 'second', 'empty', 'walk', 'lake'][i];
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
				`${2025 - (i % 3)}-04-18 12:00:00`,
				i * 10
			]
		);
		for (const tag of tags) db.run('INSERT INTO content_metadata_tag VALUES (?,?)', [id, tag]);
		const body = `<h2 id="起点">起点</h2><pre><a-k>let</a-k> x = 1; // ${slug}</pre>
			<p><img src="/uploads/1.svg" alt="插图" width="640" height="360"></p>
			<h2 id="end">结尾</h2><p><a href="/articles/second">下一篇</a></p>`;
		db.run(
			'INSERT INTO content (content_metadata_id,title,original_text,rendered_html,toc,summary,intro) VALUES (?,?,?,?,?,?,?)',
			[
				id,
				title,
				'图文描述',
				gallery ? '<p>图文正文</p>' : body,
				JSON.stringify([
					{ level: 1, id: '起点', text: '起点' },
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
