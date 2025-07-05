import * as RadixToast from "@radix-ui/react-toast";
import { useImperativeHandle, useRef, useState } from "react";

export type ToastType = "default" | "success" | "error";

export type ToastHandle = {
	show: (
		message: string,
		options?: { type?: ToastType; duration?: number },
	) => void;
};

type Props = {
	ref: React.Ref<ToastHandle>;
};

const Toast: React.FC<Props> = ({ ref }) => {
	const [open, setOpen] = useState(false);
	const [message, setMessage] = useState("");
	const [type, setType] = useState<ToastType>("default");
	const timerRef = useRef<NodeJS.Timeout>(undefined);

	useImperativeHandle(ref, () => ({
		show(msg: string, options = {}) {
			const { type = "default", duration = 3000 } = options;
			setMessage(msg);
			setType(type);
			setOpen(true);
			clearTimeout(timerRef.current);
			timerRef.current = setTimeout(() => setOpen(false), duration);
		},
	}));

	return (
		<RadixToast.Root
			open={open}
			onOpenChange={setOpen}
			className={`toast rounded-2xl shadow-lg p-3 ${
				type === "success"
					? "bg-green-100 border border-green-300 text-green-800"
					: type === "error"
						? "bg-red-100 border border-red-300 text-red-800"
						: "bg-white"
			}`}
		>
			<RadixToast.Title>{message}</RadixToast.Title>
		</RadixToast.Root>
	);
};

export default Toast;
