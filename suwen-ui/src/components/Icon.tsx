export type IconName =
	| 'archive'
	| 'arrowLeft'
	| 'arrowRight'
	| 'arrowUpRight'
	| 'arrowUpToLine'
	| 'bell'
	| 'bookImage'
	| 'bookText'
	| 'chevronDown'
	| 'chevronRight'
	| 'eye'
	| 'github'
	| 'logOut'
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
