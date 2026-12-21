import EmblaCarousel, { type EmblaCarouselType } from 'embla-carousel';
import { createSignal, For, onSettled, Show } from 'solid-js';
import type { Short } from '../lib/type';
import { Cover } from './Common';
import Icon from './Icon';

export default function Gallery(props: {
	item: Pick<Short, 'title' | 'coverImages'>;
	href?: string;
	lazy?: boolean;
}) {
	let viewport!: HTMLDivElement;
	let carousel: EmblaCarouselType | undefined;
	const [index, setIndex] = createSignal(0);
	const count = () => props.item.coverImages.length;

	onSettled(() => {
		if (count() < 2) return;
		carousel = EmblaCarousel(viewport, {
			align: 'start',
			loop: true,
			breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } }
		});
		carousel.on('select', (api) => setIndex(api.selectedScrollSnap()));
		return () => carousel?.destroy();
	});

	function keydown(event: KeyboardEvent) {
		if (event.key === 'ArrowLeft') carousel?.scrollPrev();
		else if (event.key === 'ArrowRight') carousel?.scrollNext();
		else return;
		event.preventDefault();
	}

	return (
		<div
			class="relative mb-5 overflow-hidden rounded-md"
			role="group"
			aria-label={props.item.title}
			onKeyDown={keydown}
		>
			<div
				ref={(el) => {
					viewport = el;
				}}
				class="overflow-hidden"
			>
				<div class={['flex touch-pan-y', props.href ? 'h-48' : 'h-[40vh]']}>
					<For
						each={props.item.coverImages}
						fallback={<Cover size="card" title={props.item.title} />}
					>
						{(image, i) => (
							<div
								class="h-full min-w-0 flex-[0_0_100%]"
								aria-hidden={index() !== i() ? 'true' : 'false'}
							>
								<Show
									when={props.href}
									fallback={
										<Cover
											image={image}
											title={props.item.title}
											size="full"
											priority={i() === 0}
											lazy={i() > 0}
										/>
									}
								>
									<a
										href={props.href}
										draggable={false}
										tabindex={index() === i() ? 0 : -1}
										class="block size-full"
									>
										<Cover
											image={image}
											title={props.item.title}
											size="card"
											lazy={props.lazy || i() > 0}
										/>
									</a>
								</Show>
							</div>
						)}
					</For>
				</div>
			</div>
			<Show when={count() > 1}>
				<button
					type="button"
					aria-label="上一张"
					class="gallery-button left-4"
					onClick={() => carousel?.scrollPrev()}
				>
					<Icon name="arrowLeft" />
				</button>
				<button
					type="button"
					aria-label="下一张"
					class="gallery-button right-4"
					onClick={() => carousel?.scrollNext()}
				>
					<Icon name="arrowRight" />
				</button>
				<span class="sr-only" aria-live="polite">
					第 {index() + 1} 张，共 {count()} 张
				</span>
			</Show>
		</div>
	);
}
