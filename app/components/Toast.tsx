import * as RadixToast from "@radix-ui/react-toast";
import { useImperativeHandle, useRef, useState } from "react";

export type ToastHandle = {
	show: (message: string, duration?: number) => void;
};

type Props = {
	ref: React.Ref<ToastHandle>;
};

const Toast: React.FC<Props> = ({ ref }) => {
	const [open, setOpen] = useState(false);
	const [message, setMessage] = useState("");
	const timerRef = useRef<NodeJS.Timeout>(undefined);

	useImperativeHandle(ref, () => ({
		show(msg: string, duration = 3000) {
			setMessage(msg);
			setOpen(true);
			clearTimeout(timerRef.current);
			timerRef.current = setTimeout(() => setOpen(false), duration);
		},
	}));

	return (
		<RadixToast.Root
			open={open}
			onOpenChange={setOpen}
			className="toast bg-white rounded-2xl shadow-lg p-3"
		>
			<RadixToast.Title>{message}</RadixToast.Title>
		</RadixToast.Root>
	);
};

export default Toast;
