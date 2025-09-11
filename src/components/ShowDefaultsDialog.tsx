import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { marked } from "marked";
import { useTRPC } from "../trpc/react";

interface ShowDefaultsDialogProps {
	loId: number | null;
	onClose: () => void;
}

export default function ShowDefaultsDialog({
	loId,
	onClose,
}: ShowDefaultsDialogProps) {
	const trpc = useTRPC();

	const defaultContent = useQuery(
		trpc.admin.getDefaultContent.queryOptions(
			{ loId: loId ?? 0 },
			{ enabled: loId !== null },
		),
	);

	return (
		<Dialog.Root
			open={loId !== null}
			onOpenChange={(open) => !open && onClose()}
		>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-all duration-200" />
				<Dialog.Content className="fixed inset-0 z-10 flex items-center justify-center">
					<div className="bg-white shadow-xl rounded-2xl max-w-4xl max-h-[80vh] w-full mx-4 border border-gray-100 overflow-hidden flex flex-col">
						<div className="p-6 border-b border-gray-200">
							<Dialog.Title className="text-2xl font-bold text-gray-900">
								Default Content: {defaultContent.data?.loName || "Loading..."}
							</Dialog.Title>
						</div>

						<div className="flex-1 overflow-y-auto p-6">
							{defaultContent.isLoading && (
								<div className="flex items-center justify-center h-32">
									<div className="text-gray-600">
										Loading default content...
									</div>
								</div>
							)}

							{defaultContent.data && (
								<div className="space-y-6">
									{/* Default Lesson */}
									<div>
										<h3 className="text-lg font-semibold mb-3 text-gray-900">
											Default Lesson
										</h3>
										<div className="border rounded-lg p-4 bg-gray-50">
											<div
												className="prose max-w-full prose-hr:my-8"
												dangerouslySetInnerHTML={{
													__html: marked(
														defaultContent.data.defaultLesson,
													) as string,
												}}
											/>
										</div>
									</div>

									{/* Default Questions */}
									<div>
										<h3 className="text-lg font-semibold mb-3 text-gray-900">
											Default Questions ({defaultContent.data.questions.length})
										</h3>
										<div className="space-y-4">
											{defaultContent.data.questions.map((question, index) => (
												<div
													key={question.id}
													className="border rounded-lg p-4 bg-white"
												>
													<div className="font-medium mb-3 text-gray-900">
														Question {index + 1}: {question.text}
													</div>

													{question.type === "multiple_choice" &&
														question.options && (
															<div className="ml-4 space-y-2">
																{question.options.map((option, optIndex) => (
																	<div
																		key={optIndex}
																		className={`p-3 rounded-lg ${
																			optIndex === question.correctOption
																				? "bg-green-100 border border-green-300 text-green-800"
																				: "bg-gray-50 text-gray-700"
																		}`}
																	>
																		{String.fromCharCode(65 + optIndex)}.{" "}
																		{option}
																		{optIndex === question.correctOption && (
																			<span className="ml-2 text-green-600 font-medium">
																				✓ Correct
																			</span>
																		)}
																	</div>
																))}
															</div>
														)}
												</div>
											))}
										</div>
									</div>
								</div>
							)}
						</div>

						<div className="p-6 border-t border-gray-200">
							<button
								type="button"
								onClick={onClose}
								className="px-6 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors"
							>
								Close
							</button>
						</div>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
