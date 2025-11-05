import { Link } from "@tanstack/react-router";

interface Props {
	titleSlug: string;
	chapterSlug: string;
	loSlug: string;
	hasAccess: boolean;
	className?: string;
	onShowPaywall: () => void;
}
const LOLink: React.FC<React.PropsWithChildren<Props>> = ({
	titleSlug,
	chapterSlug,
	loSlug,
	hasAccess,
	className,
	onShowPaywall,
	children,
}) => {
	if (hasAccess)
		return (
			<Link
				to="/certification/$titleSlug/chapter/$chapterSlug/lesson/$loSlug"
				params={{ titleSlug, chapterSlug, loSlug }}
				className={className}
			>
				{children}
			</Link>
		);
	return (
		<button type="button" className={className} onClick={onShowPaywall}>
			{children}
		</button>
	);
};

export default LOLink;
