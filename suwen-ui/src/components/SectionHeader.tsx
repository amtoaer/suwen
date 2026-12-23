import { dynamic } from '@solidjs/web';
import type { ParentProps } from 'solid-js';
import Icon, { type IconName } from './Icon';

type SectionHeaderProps = ParentProps<{
	as: 'h1' | 'h2';
	icon: IconName;
	title: string;
}>;

export default function SectionHeader(props: SectionHeaderProps) {
	const Heading = dynamic(() => props.as);
	return (
		<div class="mb-4 flex flex-wrap items-center justify-end gap-x-3">
			<Heading class="section-heading">
				<Icon name={props.icon} class="size-[1em]" />
				{props.title}
			</Heading>
			{props.children}
		</div>
	);
}
