import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { useRef, useState } from "react";
import { authClient } from "../lib/authClient";
import { useTRPC } from "../trpc/react";
import Toast, { type ToastHandle } from "./Toast";

interface Props {
	show: boolean;
	onClose: () => void;
}

const DeleteAccountModal: React.FC<Props> = ({ show, onClose }) => {
	const trpc = useTRPC();
	const navigate = useNavigate();
	const [step, setStep] = useState(1);

	const handleClose = () => {
		setStep(1);
		onClose();
	};

	const toastRef = useRef<ToastHandle>(null);
	const handleDelete = async () => {
		if (step === 1) {
			setStep(2);
			setTimeout(() => setStep(3), 1000);
		}
		if (step === 3) {
			setStep(4);
			const result = await authClient.deleteUser();
			if (result.error)
				toastRef.current?.show(
					`Error deleting account: ${result.error.message}`,
				);
			if (result.data) {
				toastRef.current?.show("Account deleted successfully.");
				navigate({ to: "/" });
			}
		}
	};

	return (
		<Dialog.Root open={show} onOpenChange={(open) => !open && handleClose()}>
			<Toast ref={toastRef} />
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-all duration-200" />
				<Dialog.Content className="fixed inset-0 z-10 flex items-center justify-center">
					<div className="flex flex-col items-center justify-center bg-white p-8 shadow-xl rounded-2xl max-w-md w-full mx-4 border border-gray-100">
						<Dialog.Title className="text-2xl font-bold text-gray-900 mb-2">
							Delete Your Account?
						</Dialog.Title>

						<Dialog.Description className="text-gray-600 mb-4">
							We'd love to keep you, but if you really want to go, we
							understand. Deleting your account will remove all your data.
						</Dialog.Description>

						<div className="flex gap-4">
							<button
								type="button"
								onClick={handleClose}
								className="px-4 py-2 bg-gray-200 text-gray-800 rounded hover:bg-gray-300 transition-colors"
							>
								Cancel
							</button>
							<motion.button
								type="button"
								className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 transition-colors disabled:opacity-50"
								onClick={handleDelete}
								layout
								disabled={step === 2}
							>
								{step === 1 ? "Delete" : "Confirm Delete"}
							</motion.button>
						</div>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
};

export default DeleteAccountModal;
