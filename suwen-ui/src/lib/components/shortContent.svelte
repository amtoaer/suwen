<script lang="ts">
	import {
		Carousel,
		CarouselContent,
		CarouselItem,
		CarouselPrevious,
		CarouselNext
	} from '@/components/ui/carousel';

	let { coverImages, title, content, renderedHtml } = $props();
</script>

<article class="max-w-4xl mx-auto">
	<Carousel
		class="relative mb-5 h-[40vh] group rounded-md overflow-hidden [&>[data-slot=carousel-content]]:h-full"
		opts={{
			align: 'start',
			loop: true
		}}
	>
		<CarouselPrevious class="top-1/2 left-4 z-10" />
		<CarouselContent class="h-full">
			{#each coverImages as image (image)}
				<CarouselItem class="h-full">
					<img fetchpriority="high" src={image} alt={title} class="object-contain size-full" />
				</CarouselItem>
			{/each}
		</CarouselContent>
		<CarouselNext class="top-1/2 right-4 z-10" />
	</Carousel>
	<span class="prose">
		<h3>{title}</h3>
		<!-- eslint-disable-next-line -->
		<p>{@html renderedHtml || content}</p>
	</span>
</article>
