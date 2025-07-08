import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { useCallback, useEffect, useState } from "react";
import { CheckIcon } from "../lib/icons";
import { useTRPC } from "../trpc/react";

interface GoalsDialogProps {
	show: boolean;
	onClose: () => void;
	remainingLOs: number;
	titleId: number;
}

const GoalsDialog: React.FC<GoalsDialogProps> = ({
	show,
	onClose,
	remainingLOs,
	titleId,
}) => {
	const [selectedDate, setSelectedDate] = useState<string>("");
	const [isLoading, setIsLoading] = useState(false);
	const today = new Date();
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	const { data: goalData, isLoading: isLoadingGoal } = useQuery(
		trpc.goals.getGoal.queryOptions({ titleId }, { enabled: show }),
	);

	const setGoalMutation = useMutation(
		trpc.goals.setGoal.mutationOptions({
			onSuccess: () => {
				queryClient.invalidateQueries({
					queryKey: trpc.goals.getGoal.queryKey({ titleId }),
				});
			},
		}),
	);

	const formatDateForInput = useCallback((date: Date) => {
		return date.toISOString().split("T")[0];
	}, []);

	const calculateDays = () => {
		if (!selectedDate) return 0;
		return dayjs(selectedDate).diff(dayjs(today), "day");
	};

	const calculateLOsPerDay = () => {
		const days = calculateDays();
		if (days === 0) return 0;
		return Math.ceil(remainingLOs / days);
	};

	useEffect(() => {
		if (goalData?.targetDate) {
			setSelectedDate(formatDateForInput(new Date(goalData.targetDate)));
		} else {
			setSelectedDate(formatDateForInput(dayjs().add(30, "day").toDate()));
		}
	}, [goalData, formatDateForInput]);

	const handleSubmit = () => {
		if (selectedDate) {
			setIsLoading(true);
			try {
				setGoalMutation.mutate({ titleId, targetDate: selectedDate });
				onClose();
			} finally {
				setIsLoading(false);
			}
		}
	};

	return (
		<Dialog.Root open={show} onOpenChange={(open) => !open && onClose()}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-all duration-200" />
				<Dialog.Content className="fixed inset-0 z-10 flex items-center justify-center my-[5vh]">
					<div className="relative flex flex-col gap-6 w-full lg:w-[550px] max-h-full overflow-auto bg-white m-4 p-8 rounded-[2rem] shadow-[0_8px_30px_rgb(0,0,0,0.12)]">
						<Dialog.Close className="absolute top-6 right-6">
							<svg
								className="w-6 h-6 fill-none stroke-black stroke-2"
								viewBox="0 0 24 24"
								strokeLinecap="round"
							>
								<title>close</title>
								<path d="M18 6L6 18M6 6l12 12" />
							</svg>
						</Dialog.Close>

						<div className="flex flex-col gap-2">
							<Dialog.Title className="text-2xl font-semibold text-gray-900">
								Set Your Study Goals
							</Dialog.Title>
							<Dialog.Description className="font-light text-gray-600">
								Choose a target date to complete all learning objectives
							</Dialog.Description>
						</div>

						<div className="flex flex-col gap-4">
							<div className="flex flex-col gap-2">
								<label
									htmlFor="target-date"
									className="font-medium text-gray-700"
								>
									Target Completion Date
								</label>
								<input
									id="target-date"
									type="date"
									className="border border-gray-300 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#5599B4]"
									min={formatDateForInput(today)}
									defaultValue={
										goalData?.targetDate
											? formatDateForInput(goalData.targetDate)
											: ""
									}
									onChange={(e) => setSelectedDate(e.target.value)}
								/>
							</div>

							{selectedDate && (
								<div className="bg-[#5599B4]/10 p-4 rounded-xl">
									<h4 className="font-medium text-gray-700 mb-3">
										Your Study Plan:
									</h4>
									<ul className="space-y-3">
										<li className="flex items-center gap-2">
											<CheckIcon />
											<span>
												<strong>{remainingLOs}</strong> total learning
												objectives
											</span>
										</li>
										<li className="flex items-center gap-2">
											<CheckIcon />
											<span>
												<strong>{calculateDays()}</strong> days until your
												target date
											</span>
										</li>
										<li className="flex items-center gap-2">
											<CheckIcon />
											<span className="font-semibold text-[#5599B4]">
												Study <strong>{calculateLOsPerDay()}</strong> learning
												objectives per day
											</span>
										</li>
									</ul>
								</div>
							)}
						</div>

						<button
							type="button"
							className="w-full bg-[#5599B4] text-white p-3 mt-2 rounded-full font-semibold"
							onClick={handleSubmit}
							disabled={
								!selectedDate ||
								isLoading ||
								isLoadingGoal ||
								setGoalMutation.isPending
							}
						>
							{isLoading ? "Saving..." : "Set My Goal"}
						</button>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
};

export default GoalsDialog;
