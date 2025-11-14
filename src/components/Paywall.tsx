// biome-ignore-all lint/suspicious/noConsole: allow logging TODO to console
import * as Dialog from "@radix-ui/react-dialog";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { useAnalyticsEvent } from "../hooks/useAnalyticsEvent";
import { CheckIcon } from "../lib/icons";
import { useTRPC } from "../trpc/react";
import { useToast } from "./ToastContext";

interface Props {
	show: boolean;
	onClose?: () => void;
	title?: {
		id: number;
		name: string;
		slug: string;
		price: number;
	};
}

const Paywall: React.FC<Props> = ({ show, onClose, title }) => {
	const trpc = useTRPC();
	const toast = useToast();

	// Analytics tracking
	const analytics = useAnalyticsEvent();

	// Track when paywall is displayed (only when show changes to true)
	const trackPaywallDisplayed = useEffectEvent(() => {
		if (title) {
			analytics.track({
				eventType: "paywall_displayed",
				metadata: {
					titleId: title.id,
					titleSlug: title.slug,
					titleName: title.name,
					price: title.price,
				},
			});
		}
	});

	useEffect(() => {
		if (show) trackPaywallDisplayed();
	}, [show]);

	const createPurchaseUrl = useMutation(
		trpc.billing.titleCheckoutUrl.mutationOptions(),
	);
	const handlePurchase = async () => {
		if (!title) return;

		// Track purchase button click
		analytics.track({
			eventType: "paywall_purchase_clicked",
			metadata: {
				titleId: title.id,
				titleSlug: title.slug,
				titleName: title.name,
				price: title.price,
			},
		});

		toast.show("Redirecting to checkout...", { type: "loading" });
		const checkoutUrl = await createPurchaseUrl.mutateAsync({
			titleId: title.id,
		});
		if (!checkoutUrl)
			return toast.show("Failed to get checkout URL", { type: "error" });
		window.location.href = checkoutUrl;
	};

	const createSubscriptionUrl = useMutation(
		trpc.billing.subscriptionUrl.mutationOptions(),
	);
	const handleSubscribe = async () => {
		if (!title) return;

		// Track subscribe button click
		analytics.track({
			eventType: "paywall_subscribe_clicked",
			metadata: {
				titleId: title.id,
				titleSlug: title.slug,
				titleName: title.name,
			},
		});

		toast.show("Redirecting to checkout...", { type: "loading" });
		const checkoutUrl = await createSubscriptionUrl.mutateAsync({
			returnToTitleSlug: title.slug,
		});
		if (!checkoutUrl)
			return toast.show("Failed to get checkout URL", { type: "error" });
		window.location.href = checkoutUrl;
	};

	if (!title) return null;

	return (
		<Dialog.Root open={show} onOpenChange={(open) => !open && onClose?.()}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-all duration-200" />
				<Dialog.Content className="fixed inset-0 z-10 flex items-center justify-center my-[5vh]">
					<div className="relative flex flex-col gap-8 w-full lg:w-[750px] max-h-full overflow-auto bg-white m-4 p-10 rounded-[3rem] shadow-[0_8px_30px_rgb(0,0,0,0.12)]">
						<Dialog.Close className="absolute top-8 right-8">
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
								Unlock {title.name}
							</Dialog.Title>
							<Dialog.Description className="font-light">
								Get unlimited access to all content
							</Dialog.Description>
						</div>

						<div className="grid grid-cols-1 lg:flex gap-4">
							<div className="p-5 rounded-3xl flex-1 bg-[#F7F7F7] border-2 border-[#165DFB]">
								<div className="flex justify-between items-center mb-2">
									<h3 className="font-semibold text-xl">Monthly</h3>
									<div>
										<span className="text-sm line-through mr-2">$75</span>
										<span className="text-lg font-semibold">$45 / mo</span>
									</div>
								</div>
								<p className="text-sm text-gray-600 mb-3">
									Full access to all courses and features
								</p>
								<button
									type="button"
									className="w-full bg-[#165DFB] text-white p-2.5 mt-6 rounded-full flex items-center justify-center gap-1"
									onClick={handleSubscribe}
								>
									<div className="font-light">Subscribe Now</div>
									<svg className="w-4 h-6 fill-none" viewBox="0 0 17 17">
										<path
											d="M9.13824 3.55555L13.5827 8.22221M13.5827 8.22221L9.13824 12.8889M13.5827 8.22221L2.91602 8.22221"
											stroke="white"
											strokeWidth="1.33333"
											strokeLinecap="round"
										/>
									</svg>
								</button>
							</div>

							<div className="p-5 rounded-3xl flex-1 bg-[#F7F7F7]">
								<div className="flex justify-between items-center mb-2">
									<h3 className="font-semibold text-xl">Single Course</h3>
									<div>
										<span className="text-sm line-through text-gray-500 mr-2">
											$100
										</span>
										<span className="text-lg font-semibold">
											${title.price / 100}
										</span>
									</div>
								</div>
								<p className="text-sm text-gray-600 mb-3">
									Full access to one course
								</p>
								<button
									type="button"
									className="w-full bg-gray-800 text-white font-medium p-2.5 mt-6 rounded-full flex items-center justify-center gap-1"
									onClick={handlePurchase}
								>
									<div className="text-base font-light">Purchase Course</div>
									<svg className="w-4 h-6 fill-none" viewBox="0 0 17 17">
										<title>right arrow</title>
										<path
											d="M9.13824 3.55555L13.5827 8.22221M13.5827 8.22221L9.13824 12.8889M13.5827 8.22221L2.91602 8.22221"
											stroke="white"
											strokeWidth="1.33333"
											strokeLinecap="round"
										/>
									</svg>
								</button>
							</div>
						</div>

						<div className="bg-gray-50 p-4 rounded-xl">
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
									<span className="text-sm">Personalized flashcards</span>
								</li>
								<li className="flex items-center gap-2">
									<CheckIcon />
									<span className="text-sm">
										Personalized learning experience
									</span>
								</li>
							</ul>
						</div>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
};

export default Paywall;
