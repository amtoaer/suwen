type IconName =
	| 'archive'
	| 'arrowLeft'
	| 'arrowRight'
	| 'bell'
	| 'bookImage'
	| 'chevronDown'
	| 'chevronRight'
	| 'circlePlus'
	| 'eye'
	| 'languages'
	| 'messageCircle'
	| 'messageSquare'
	| 'messageSquareCode'
	| 'rss'
	| 'sparkles'
	| 'tag'
	| 'thumbsUp'
	| 'trash'
	| 'triangleAlert';

export default function Icon(props: { name: IconName; class?: string }) {
	return (
		<span aria-hidden="true" data-icon={props.name} class={['icon', props.class || 'size-4']} />
	);
}
