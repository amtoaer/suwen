import { HydrationScript } from '@solidjs/web';
import type { ParentProps } from 'solid-js';

export default function Document(props: ParentProps) {
	return (
		<html lang="zh-CN">
			<head>
				<meta charset="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<link rel="preconnect" href="https://obj.amto.cc" crossorigin="anonymous" />
				<link rel="stylesheet" href="https://obj.amto.cc/font/lxgw-wenkai-screen/result.min.css" />
				<link rel="stylesheet" href="https://obj.amto.cc/font/maple-mono/index.min.css" />
				<link rel="alternate" type="application/rss+xml" title="RSS" href="/feed" />
				<HydrationScript />
			</head>
			<body>{props.children}</body>
		</html>
	);
}
