import type { RouteProps } from '@solidjs/router';
import { createMemo, Show } from 'solid-js';
import { PageHead, ResultView } from '../components/Common';
import Gallery from '../components/Gallery';
import { short } from '../lib/data';

export default function Short(props: RouteProps<'/shorts/:slug'>) {
	const data = createMemo(() => short(props.params.slug));
	return (
		<ResultView result={data()}>
			{(item) => (
				<article class="mx-auto max-w-4xl">
					<PageHead title={item.title} description={item.content} />
					<Show when={item.coverImages.length}>
						<Gallery item={item} />
					</Show>
					<div class="prose max-w-none">
						<h3>{item.title}</h3>
						<Show
							when={item.renderedHtml}
							fallback={<p class="whitespace-pre-wrap">{item.content}</p>}
						>
							{(html) => <div innerHTML={html()} />}
						</Show>
					</div>
				</article>
			)}
		</ResultView>
	);
}
