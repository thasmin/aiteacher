import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import { ArrowIcon, CheckIcon, LockIcon } from "../lib/icons";

interface Props {
	show: boolean;
	onClose?: () => void;
	titleName?: string;
}

const Paywall: React.FC<Props> = ({ show, onClose, titleName }) => {
	if (!titleName) return null;

	return (
		<Dialog.Root open={show} onOpenChange={(open) => !open && onClose?.()}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-all duration-200" />
				<Dialog.Content className="fixed inset-0 z-10 flex items-center justify-center max-h-10/12 mt-[5vh]">
					<div className="flex flex-col max-w-md w-full max-h-full overflow-auto mx-4 bg-white p-6 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.12)]">
						<div className="flex items-center gap-3 mb-4">
							<div className="bg-yellow-100 p-2 rounded-full">
								<LockIcon />
							</div>
							<div>
								<Dialog.Title className="text-2xl font-bold text-gray-900">
									Unlock {titleName}
								</Dialog.Title>
								<Dialog.Description className="text-gray-500 text-sm">
									Get unlimited access to all content
								</Dialog.Description>
							</div>
						</div>

						<div className="grid grid-cols-1 gap-4 my-4">
							<div className="border-2 border-blue-500 rounded-xl p-4 bg-blue-50">
								<div className="flex justify-between items-center mb-2">
									<h3 className="font-bold text-lg">Monthly Subscription</h3>
									<span className="text-xl font-bold text-blue-600">$9.99</span>
								</div>
								<p className="text-sm text-gray-600 mb-3">
									Full access to all courses and features
								</p>
								<button
									type="button"
									className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
									onClick={() => console.log("TODO: purchase subscription")}
								>
									Subscribe Now
									<span className="w-5 h-5">
										<ArrowIcon />
									</span>
								</button>
							</div>

							<div className="border-2 border-gray-200 rounded-xl p-4">
								<div className="flex justify-between items-center mb-2">
									<h3 className="font-bold text-lg">Single Course</h3>
									<span className="text-xl font-bold text-gray-900">
										$19.99
									</span>
								</div>
								<p className="text-sm text-gray-600 mb-3">
									Lifetime access to {titleName}
								</p>
								<button
									type="button"
									className="w-full bg-gray-800 hover:bg-gray-900 text-white font-medium py-2 px-4 rounded-lg transition-colors"
									onClick={() => console.log("TODO: purchase course")}
								>
									Purchase Course
								</button>
							</div>
						</div>

						<div className="my-4 bg-gray-50 p-4 rounded-xl">
							<h4 className="font-medium text-gray-700 mb-2">
								What you'll get:
							</h4>
							<ul className="space-y-2">
								<li className="flex items-center gap-2">
									<CheckIcon />
									<span className="text-sm">
										Complete access to all lessons
									</span>
								</li>
								<li className="flex items-center gap-2">
									<CheckIcon />
									<span className="text-sm">
										Interactive assessments and quizzes
									</span>
								</li>
								<li className="flex items-center gap-2">
									<CheckIcon />
									<span className="text-sm">
										Personalized learning experience
									</span>
								</li>
							</ul>
						</div>

						<div className="flex justify-center gap-4 mt-2">
							{!onClose && (
								<Link
									to="/"
									className="text-gray-600 hover:text-gray-900 text-sm font-medium"
								>
									Go back to home
								</Link>
							)}
							{onClose && (
								<button
									type="button"
									className="text-gray-600 hover:text-gray-900 text-sm font-medium"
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
