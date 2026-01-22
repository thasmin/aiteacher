import * as Dialog from "@radix-ui/react-dialog";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { useAnalyticsEvent } from "../hooks/useAnalyticsEvent";
import { isZeroDecimalCurrency } from "../lib/pricingConstants";
import { useTRPC } from "../trpc/react";
import { useToast } from "./ToastContext";

// Popular currencies for the selector
const CURRENCY_OPTIONS = [
	{ code: "USD", name: "US Dollar", symbol: "$" },
	{ code: "EUR", name: "Euro", symbol: "€" },
	{ code: "GBP", name: "British Pound", symbol: "£" },
	{ code: "CAD", name: "Canadian Dollar", symbol: "CA$" },
	{ code: "AUD", name: "Australian Dollar", symbol: "A$" },
	{ code: "JPY", name: "Japanese Yen", symbol: "¥" },
	{ code: "INR", name: "Indian Rupee", symbol: "₹" },
	{ code: "BRL", name: "Brazilian Real", symbol: "R$" },
	{ code: "MXN", name: "Mexican Peso", symbol: "MX$" },
	{ code: "CHF", name: "Swiss Franc", symbol: "CHF" },
	{ code: "CNY", name: "Chinese Yuan", symbol: "¥" },
	{ code: "KRW", name: "South Korean Won", symbol: "₩" },
	{ code: "SGD", name: "Singapore Dollar", symbol: "S$" },
	{ code: "NZD", name: "New Zealand Dollar", symbol: "NZ$" },
	{ code: "SEK", name: "Swedish Krona", symbol: "kr" },
	{ code: "NOK", name: "Norwegian Krone", symbol: "kr" },
	{ code: "DKK", name: "Danish Krone", symbol: "kr" },
	{ code: "PLN", name: "Polish Zloty", symbol: "zł" },
] as const;

interface Props {
	show: boolean;
	onClose?: () => void;
	title?: {
		id: number;
		name: string;
		slug: string;
		price: number;
		currency: string;
	};
}

const Paywall: React.FC<Props> = ({ show, onClose, title }) => {
	const trpc = useTRPC();
	const toast = useToast();

	// Get user's locale for currency conversion
	const userLocale = useMemo(() => {
		if (typeof navigator !== "undefined") {
			return navigator.language;
		}
		return "en-US";
	}, []);

	// State for manually selected currency (undefined = use auto-detected)
	const [selectedCurrency, setSelectedCurrency] = useState<string | undefined>(
		undefined,
	);

	// Fetch localized price based on selected currency or user's locale
	const localizedPriceQuery = useQuery(
		trpc.billing.getLocalizedPrice.queryOptions(
			{
				titleId: title?.id ?? 0,
				locale: selectedCurrency ? undefined : userLocale,
				currency: selectedCurrency,
			},
			{
				enabled: !!title && show,
				placeholderData: keepPreviousData,
			},
		),
	);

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
			currency: selectedCurrency ?? displayCurrency,
		});
		if (!checkoutUrl)
			return toast.show("Failed to get checkout URL", { type: "error" });
		window.location.href = checkoutUrl;
	};

	if (!title) return null;

	// Use localized price if available, otherwise fall back to original price
	const displayPrice = localizedPriceQuery.data?.price ?? title.price;
	const displayCurrency =
		localizedPriceQuery.data?.currency ?? title.currency;
	const isConverted = localizedPriceQuery.data?.isConverted ?? false;
	const isFixedPrice = localizedPriceQuery.data?.isFixedPrice ?? false;
	// USD exchange rate for converting comparison prices (which are always in USD)
	const usdExchangeRate = localizedPriceQuery.data?.usdExchangeRate ?? 1;

	// Zero-decimal currencies (JPY, KRW) don't need division by 100
	const divisor = isZeroDecimalCurrency(displayCurrency) ? 1 : 100;

	const formatUsdPrice = (amountInCents: number) =>
		new Intl.NumberFormat(userLocale, {
			style: "currency",
			currency: displayCurrency,
			maximumFractionDigits: 0,
		}).format((amountInCents * usdExchangeRate) / divisor);

	const priceDisplay = new Intl.NumberFormat(userLocale, {
		style: "currency",
		currency: displayCurrency,
	}).format(displayPrice / divisor);

	// Comparison prices (in USD cents, converted to display currency using USD rate)
	const bootcampPrice = formatUsdPrice(20000); // $200
	const onlineCoursePrice = formatUsdPrice(2900); // $29

	return (
		<Dialog.Root open={show} onOpenChange={(open) => !open && onClose?.()}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-all duration-200" />
				<Dialog.Content className="fixed inset-0 z-10 flex items-center justify-center p-4 overflow-hidden font-sans text-slate-900">
					{/* Background blobs */}
					<div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-400 rounded-full mix-blend-multiply filter blur-3xl opacity-20" />
					<div className="absolute -bottom-24 -right-24 w-96 h-96 bg-orange-400 rounded-full mix-blend-multiply filter blur-3xl opacity-20" />

					<div className="relative w-full max-w-4xl max-h-full overflow-auto bg-white/90 backdrop-blur-md rounded-[2rem] shadow-2xl border border-white">
						{/* Close button */}
						<Dialog.Close className="absolute top-6 right-6 z-10">
							<svg
								className="w-6 h-6 fill-none stroke-slate-400 stroke-2 hover:stroke-slate-600 transition-colors"
								viewBox="0 0 24 24"
								strokeLinecap="round"
							>
								<title>close</title>
								<path d="M18 6L6 18M6 6l12 12" />
							</svg>
						</Dialog.Close>

						{/* Header */}
						<div className="pt-10 pb-6 px-6 text-center">
							<Dialog.Title className="text-3xl md:text-4xl font-extrabold tracking-tight text-slate-900">
								Stop Guessing. Start Passing.
							</Dialog.Title>
							<Dialog.Description className="mt-2 text-slate-500 text-lg">
								Master the {title.name} with a Personalized Roadmap.
							</Dialog.Description>
						</div>

						<div className="grid grid-cols-1 md:grid-cols-12 border-t border-slate-100">
							{/* Left column - Features */}
							<div className="md:col-span-7 p-8 md:p-12 space-y-8 bg-linear-110 from-kgg-blue/40 to-kgg-orange/40">
								<div className="flex gap-4 p-4 bg-blue-50 border border-blue-100 rounded-2xl">
									<span className="text-2xl">🛡️</span>
									<div>
										<h4 className="font-bold text-blue-900">
											Money-Back Pass Guarantee
										</h4>
										<p className="text-sm text-blue-900/80 leading-relaxed">
											Study with confidence. If you don't pass your AWS
											certification, we'll refund your {priceDisplay}. No
											questions asked.
										</p>
									</div>
								</div>

								<ul className="space-y-6">
									<li className="flex gap-4 items-center">
										<div className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">
											✓
										</div>
										<div>
											<p className="font-bold text-slate-800">
												Complete Lesson Access
											</p>
											<p className="text-sm text-slate-700">
												All current and future content for this exam.
											</p>
										</div>
									</li>
									<li className="flex gap-4 items-center">
										<div className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">
											✓
										</div>
										<div>
											<p className="font-bold text-slate-800">
												AI-Driven Interactive Quizzes
											</p>
											<p className="text-sm text-slate-700">
												Assessments that adapt to your specific learning pace.
											</p>
										</div>
									</li>
									<li className="flex gap-4 items-center">
										<div className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">
											✓
										</div>
										<div>
											<p className="font-bold text-slate-800">
												Smart Knowledge Gap Flashcards
											</p>
											<p className="text-sm text-slate-700">
												Focus only on what you don't know to save study time.
											</p>
										</div>
									</li>
								</ul>
							</div>

							{/* Right column - Pricing */}
							<div className="md:col-span-5 bg-slate-50/50 p-8 md:p-12 flex flex-col justify-center border-t md:border-t-0 md:border-l border-slate-100">
								<div className="text-center mb-8">
									<span className="text-5xl font-black text-slate-900">
										{priceDisplay}
									</span>
									<p className="text-slate-500 font-medium mt-1">
										One-time payment
									</p>
									{/* Fixed height container for the conversion note to prevent layout shift */}
									<div className="h-5 mt-1">
										{isConverted && !isFixedPrice && (
											<p className="text-xs text-slate-400">
												Approximate price in your local currency
											</p>
										)}
									</div>
									<p className="text-xs text-slate-400 mt-2 uppercase tracking-widest font-bold">
										Lifetime Access
									</p>

									{/* Currency selector */}
									<div className="mt-4">
										<label
											htmlFor="currency-select"
											className="sr-only"
										>
											Select currency
										</label>
										<select
											id="currency-select"
											value={selectedCurrency ?? displayCurrency}
											onChange={(e) => {
												const selected = e.target.value;
												setSelectedCurrency(
													selected.toUpperCase() ===
														title.currency.toUpperCase()
														? undefined
														: selected,
												);
											}}
											className="text-xs text-slate-500 bg-white border border-slate-200 rounded-lg px-3 py-1.5 cursor-pointer hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
										>
											{CURRENCY_OPTIONS.map((currency) => (
												<option key={currency.code} value={currency.code}>
													{currency.code} - {currency.name}
												</option>
											))}
										</select>
									</div>
								</div>

								<div className="space-y-3 mb-8">
									<div className="flex justify-between text-sm font-bold text-blue-600 pb-2">
										<span>Knowledge Gap Guide</span>
										<span>{priceDisplay}</span>
									</div>
									<div className="flex justify-between text-xs text-slate-400 line-through">
										<span>Typical AWS Bootcamps</span>
										<span>{bootcampPrice}+</span>
									</div>
									<div className="flex justify-between text-xs text-slate-400 line-through">
										<span>Online Courses</span>
										<span>{onlineCoursePrice} / mo</span>
									</div>
								</div>

								<button
									type="button"
									onClick={handlePurchase}
									className="px-8 py-4 text-white font-bold rounded-xl shadow-lg 
										bg-linear-110
										from-[color-mix(in_oklch,var(--color-kgg-blue),black_5%)]
										to-[color-mix(in_oklch,var(--color-kgg-orange),black_5%)]
										hover:from-[color-mix(in_oklch,var(--color-kgg-blue),black_10%)]
										hover:to-[color-mix(in_oklch,var(--color-kgg-orange),black_10%)]
										transition-all duration-300 transform hover:scale-[1.02]"
								>
									Get Started Now →
								</button>

								<div className="mt-6 flex items-center justify-center gap-2 text-slate-400 text-xs font-medium">
									<svg
										className="w-4 h-4"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<title>secure</title>
										<path
											strokeLinecap="round"
											strokeLinejoin="round"
											strokeWidth={2}
											d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
										/>
									</svg>
									Secure Stripe Checkout
								</div>
							</div>
						</div>

						{/* FAQ Section */}
						<div className="bg-white p-8 md:px-12 border-t border-slate-100">
							<h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-6">
								Frequently Asked Questions
							</h3>
							<div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6">
								<details className="group cursor-pointer">
									<summary className="font-bold text-slate-800 list-none flex justify-between items-center">
										How long do I have access?
										<span className="group-open:rotate-180 transition-transform text-slate-400">
											↓
										</span>
									</summary>
									<p className="text-sm text-slate-500 mt-2 leading-relaxed">
										Unlimited lifetime access. No recurring fees or
										"subscription fatigue".
									</p>
								</details>
								<details className="group cursor-pointer">
									<summary className="font-bold text-slate-800 list-none flex justify-between items-center">
										Is the content updated?
										<span className="group-open:rotate-180 transition-transform text-slate-400">
											↓
										</span>
									</summary>
									<p className="text-sm text-slate-500 mt-2 leading-relaxed">
										Yes. We update our AI models and question banks as soon as
										AWS updates the exam guides.
									</p>
								</details>
							</div>
						</div>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
};

export default Paywall;
