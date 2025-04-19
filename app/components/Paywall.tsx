import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import type { titleQueryOptions } from "../lib/queries";

type TitleData = NonNullable<
	Awaited<ReturnType<ReturnType<typeof titleQueryOptions>["queryFn"]>>
>;
interface Props {
	show: boolean;
	onClose?: () => void;
	titleData?: TitleData | null;
}

const Paywall: React.FC<Props> = ({ show, onClose, titleData }) => {
	if (!titleData) return null;
	return (
		<Dialog.Root open={show} onOpenChange={(open) => !open && onClose?.()}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/50 backdrop-blur-sm" />
				<Dialog.Content className="fixed inset-0 z-10 flex items-center justify-center">
					<div className=" flex flex-col items-center justify-center bg-white p-4 shadow-lg rounded">
						<Dialog.Title>
							Unlock {titleData.titleName} by {titleData.author}
						</Dialog.Title>
						<Dialog.Description>
							Subscribe to AI Teacher or purchase this course to continue
							studying.
						</Dialog.Description>
						<h2>You need to be a subscriber to access this title</h2>
						<p>You can purchase this title for $10 or more to unlock it.</p>
						<div className="flex gap-2 items-center">
							<button
								type="button"
								className="border rounded p-1"
								onClick={() => console.log("TODO: purchase")}
							>
								Purchase
							</button>
							{!onClose && (
								<Link to="/" className="border rounded p-1">
									Go back
								</Link>
							)}
							{onClose && (
								<button
									type="button"
									className={"border rounded p-1"}
									onClick={onClose}
								>
									Close
								</button>
							)}
						</div>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
};

export default Paywall;
