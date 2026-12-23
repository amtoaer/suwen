type IconName =
	| 'archive'
	| 'arrowLeft'
	| 'arrowRight'
	| 'arrowUpToLine'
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
	| 'triangleAlert'
	| 'x';

export default function Icon(props: { name: IconName; class?: string }) {
	return (
		<span aria-hidden="true" data-icon={props.name} class={['icon', props.class || 'size-4']} />
	);
}
