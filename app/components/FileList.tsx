import { useQuery } from "@tanstack/react-query";
import { getUserFiles } from "../lib/fileServerFns";
import clsx from "clsx";

const formatFileSize = (bytes: number) => {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getFileIcon = (contentType: string) => {
	if (contentType.startsWith("image/")) {
		return (
			<svg
				className="w-6 h-6 text-blue-500"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
			>
				<title>image</title>
				<path
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
					d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
				/>
			</svg>
		);
	}
	if (contentType === "application/pdf") {
		return (
			<svg
				className="w-6 h-6 text-red-500"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
			>
				<title>pdf</title>
				<path
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
					d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
				/>
			</svg>
		);
	}
	return (
		<svg
			className="w-6 h-6 text-gray-500"
			fill="none"
			stroke="currentColor"
			viewBox="0 0 24 24"
		>
			<title>unknown file type</title>
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="2"
				d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
			/>
		</svg>
	);
};

type File = Awaited<ReturnType<typeof getUserFiles>>["files"][number];
interface FileListProps {
	className?: string;
	onFileSelect?: (file: File) => void;
}

export function FileList({ className, onFileSelect }: FileListProps) {
	const { data, isLoading, isError, error } = useQuery({
		queryKey: ["userFiles"],
		queryFn: () => getUserFiles(),
	});

	if (isLoading) {
		return (
			<div className={clsx("p-4", className)}>
				<div className="flex items-center justify-center p-8">
					<svg
						className="animate-spin h-8 w-8 text-gray-500"
						fill="none"
						viewBox="0 0 24 24"
					>
						<title>loading</title>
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
							d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
						/>
					</svg>
				</div>
			</div>
		);
	}

	if (isError) {
		return (
			<div className={clsx("p-4", className)}>
				<div className="bg-red-50 text-red-500 p-4 rounded">
					Error loading files: {error.message}
				</div>
			</div>
		);
	}

	if (!data?.files || data.files.length === 0) {
		return (
			<div className={clsx("p-4", className)}>
				<div className="text-center p-8 text-gray-500">
					No files uploaded yet
				</div>
			</div>
		);
	}

	return (
		<div className={clsx("", className)}>
			<h2 className="text-lg font-medium mb-4">Your Files</h2>
			<div className="border rounded-lg overflow-hidden">
				<div className="divide-y">
					{data.files.map((file) => (
						<button
							type="button"
							key={file.id}
							className={clsx(
								"w-full flex items-center p-3 hover:bg-gray-100 transition-colors",
								onFileSelect && "cursor-pointer",
							)}
							onClick={() => onFileSelect?.(file)}
						>
							<div className="mr-3">{getFileIcon(file.contentType)}</div>
							<div className="flex-1 min-w-0 text-left">
								<div className="font-medium truncate">{file.originalName}</div>
								<div className="text-sm text-gray-500">
									{formatFileSize(file.size)} ·{" "}
									{new Date(file.createdAt).toLocaleDateString()}
								</div>
							</div>
							<a
								href={file.url}
								target="_blank"
								rel="noopener noreferrer"
								className="text-blue-600 hover:text-blue-800 ml-4"
								onClick={(e) => e.stopPropagation()}
							>
								<svg
									className="w-5 h-5"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<title>download</title>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth="2"
										d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
									/>
								</svg>
							</a>
						</button>
					))}
				</div>
			</div>
		</div>
	);
}
