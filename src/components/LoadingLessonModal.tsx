import * as Dialog from "@radix-ui/react-dialog";

interface Props {
	show: boolean;
}

const LoadingLessonModal: React.FC<Props> = ({ show }) => {
	return (
		<Dialog.Root open={show}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-all duration-200" />
				<Dialog.Content className="fixed inset-0 z-10 flex items-center justify-center">
					<div className="flex flex-col items-center justify-center bg-white p-8 shadow-xl rounded-2xl max-w-md w-full mx-4 border border-gray-100">
						<div className="mb-6">
							<div className="w-16 h-16 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
						</div>

						<Dialog.Title className="text-2xl font-bold text-gray-900 mb-2">
							AI Quiz Generation in Progress
						</Dialog.Title>

						<Dialog.Description className="text-gray-600 text-center mb-4">
							Your progress is being analyzed by our AI teacher to create a
							lesson and short quiz. This process typically takes 10-15 seconds.
						</Dialog.Description>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
};

export default LoadingLessonModal;
