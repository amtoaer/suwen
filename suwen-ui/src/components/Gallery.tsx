import EmblaCarousel, { type EmblaCarouselType } from 'embla-carousel';
import { createSignal, For, onSettled, Show } from 'solid-js';
import type { Short } from '../lib/type';
import { Cover } from './Common';
import Icon from './Icon';

export default function Gallery(props: {
	item: Pick<Short, 'title' | 'coverImages'>;
	href?: string;
	lazy?: boolean;
	initialImage?: number;
	onSelect?: (index: number) => void;
}) {
	let viewport!: HTMLDivElement;
	let carousel: EmblaCarouselType | undefined;
	const count = () => props.item.coverImages.length;
	const initial = props.initialImage ?? 1;
	const startIndex =
		Number.isInteger(initial) && initial > 0 && initial <= count() ? initial - 1 : 0;
	const [index, setIndex] = createSignal(startIndex);

	onSettled(() => {
		if (count() < 2) return;
		carousel = EmblaCarousel(viewport, {
			align: 'start',
			startIndex,
			loop: true,
			breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } }
		});
		carousel.on('select', (api) => {
			const selected = api.selectedScrollSnap();
			setIndex(selected);
			props.onSelect?.(selected);
		});
		return () => carousel?.destroy();
	});

	function keydown(event: KeyboardEvent) {
		if (event.key === 'ArrowLeft') carousel?.scrollPrev();
		else if (event.key === 'ArrowRight') carousel?.scrollNext();
		else return;
		event.preventDefault();
	}

	function Slides() {
		return (
			<div
				ref={(el) => {
					viewport = el;
				}}
				class="overflow-hidden"
			>
				<div
					class={['flex touch-pan-y', props.href ? 'h-48' : 'gallery-full']}
					style={{ transform: startIndex ? `translateX(-${startIndex * 100}%)` : undefined }}
				>
					<For
						each={props.item.coverImages}
						fallback={<Cover size="card" title={props.item.title} />}
					>
						{(image, i) => (
							<div class="min-w-0 flex-[0_0_100%]" aria-hidden={index() !== i() ? 'true' : 'false'}>
								<Cover
									image={image}
									title={props.item.title}
									size={props.href ? 'card' : 'full'}
									priority={!props.href && i() === startIndex}
									lazy={props.lazy || i() !== startIndex}
								/>
							</div>
						)}
					</For>
				</div>
			</div>
		);
	}

	return (
		<div
			class="gallery relative overflow-hidden rounded-md"
			role="group"
			aria-label={props.item.title}
			onKeyDown={keydown}
		>
			{/* Keep keyboard focus on a single link while the slides move underneath it. */}
			<Show when={!!props.href} fallback={<Slides />}>
				<a
					href={props.href}
					aria-label={props.item.title}
					draggable={false}
					class="block rounded-md focus-visible:-outline-offset-2"
				>
					<Slides />
				</a>
			</Show>
			<Show when={count() > 1}>
				<span
					aria-hidden="true"
					class="pointer-events-none absolute right-2.5 bottom-2.5 rounded-md bg-gray-950/70 px-2 py-0.75 text-xs text-white tabular-nums"
				>
					{index() + 1} / {count()}
				</span>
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
