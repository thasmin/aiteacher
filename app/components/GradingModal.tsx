import * as Dialog from "@radix-ui/react-dialog";

interface Props {
	show: boolean;
}

const Paywall: React.FC<Props> = ({ show }) => {
	return (
		<Dialog.Root open={show}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/50 backdrop-blur-sm" />
				<Dialog.Content className="fixed inset-0 z-10 flex items-center justify-center">
					<div className="flex flex-col items-center justify-center bg-white p-4 shadow-lg rounded">
						<Dialog.Title>Grading...</Dialog.Title>
						<Dialog.Description>
							Please wait while your answer is graded.
						</Dialog.Description>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
};

export default Paywall;
