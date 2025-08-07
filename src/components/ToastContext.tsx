import * as RadixToast from "@radix-ui/react-toast";
import type React from "react";
import { createContext, useContext, useRef, useState } from "react";

type ToastType = "default" | "success" | "error" | "loading";

type ToastContextType = {
	show: (
		message: string,
		options?: { type?: ToastType; duration?: number },
	) => void;
	close: () => void;
};

const ToastContext = createContext<ToastContextType | null>(null);

export const useToast = (): ToastContextType => {
	const context = useContext(ToastContext);
	if (!context) {
		throw new Error("useToast must be used within a ToastProvider");
	}
	return context;
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({
	children,
}) => {
	const [open, setOpen] = useState(false);
	const [message, setMessage] = useState("");
	const [type, setType] = useState<ToastType>("default");
	const timerRef = useRef<NodeJS.Timeout | undefined>(undefined);

	type ToastOptions = {
		type?: ToastType;
		duration?: number;
	};

	const close = () => setOpen(false);
	const show = (msg: string, options: ToastOptions = {}) => {
		const { type = "default", duration = 3000 } = options;
		setMessage(msg);
		setType(type);
		setOpen(true);
		clearTimeout(timerRef.current);
		if (type !== "loading") timerRef.current = setTimeout(close, duration);
	};

	return (
		<ToastContext.Provider value={{ show, close }}>
			{children}
			<RadixToast.Provider>
				<RadixToast.Root
					open={open}
					onOpenChange={setOpen}
					className={`toast rounded-2xl shadow-lg p-3 ${
						type === "success"
							? "bg-green-100 border border-green-300 text-green-800"
							: type === "error"
								? "bg-red-100 border border-red-300 text-red-800"
								: type === "loading"
									? "bg-blue-100 border border-blue-300 text-blue-800"
									: "bg-white"
					}`}
				>
					<RadixToast.Title className="flex items-center gap-2">
						{type === "loading" && (
							<svg
								className="animate-spin h-4 w-4"
								xmlns="http://www.w3.org/2000/svg"
								fill="none"
								viewBox="0 0 24 24"
							>
								<circle
									className="opacity-25"
									cx="12"
									cy="12"
									r="10"
									stroke="currentColor"
									strokeWidth="4"
								/>
								<path
									className="opacity-75"
									fill="currentColor"
									d="m4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
								/>
							</svg>
						)}
						{message}
					</RadixToast.Title>
				</RadixToast.Root>
				<RadixToast.Viewport className="fixed left-1/2 -translate-x-1/2 z-50 top-[20px]" />
			</RadixToast.Provider>
		</ToastContext.Provider>
	);
};
