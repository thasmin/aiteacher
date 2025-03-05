import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getUserFiles } from "../lib/fileServerFns";
import { MarkdownEditor } from "./MarkdownEditor";
import clsx from "clsx";

const formatFileSize = (bytes: number) => {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const FileIcon = () => {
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
};

type File = Awaited<ReturnType<typeof getUserFiles>>["files"][number];
interface FileListProps {
	className?: string;
	onFileSelect?: (file: File) => void;
}

export function FileList({ className, onFileSelect }: FileListProps) {
	const [selectedFileForMarkdown, setSelectedFileForMarkdown] =
		useState<File | null>(null);

	const { data, isLoading, isError, error, refetch } = useQuery({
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

	if (selectedFileForMarkdown) {
		return (
			<div className={className}>
				<MarkdownEditor
					fileId={selectedFileForMarkdown.id}
					fileName={selectedFileForMarkdown.originalName}
					initialMarkdown={selectedFileForMarkdown.markdownContent || ""}
					onSuccess={() => {
						setSelectedFileForMarkdown(null);
						refetch();
					}}
					onCancel={() => setSelectedFileForMarkdown(null)}
				/>
			</div>
		);
	}

	return (
		<div className={clsx("", className)}>
			<div className="border rounded-lg overflow-hidden">
				<div className="divide-y">
					{data.files.map((file) => (
						<div
							key={file.id}
							className="flex items-center p-3 hover:bg-gray-50 transition-colors"
						>
							<div className="mr-3">
								<FileIcon />
							</div>
							<div className="flex-1 min-w-0 text-left">
								<div className="font-medium truncate">{file.originalName}</div>
								<div className="text-sm text-gray-500">
									{formatFileSize(file.size)} ·{" "}
									{new Date(file.createdAt).toLocaleDateString()}
								</div>
							</div>
							<div className="flex items-center space-x-2">
								{!file.hasMarkdown && (
									<button
										type="button"
										onClick={() => setSelectedFileForMarkdown(file)}
										className="px-2 py-1 text-xs bg-yellow-100 text-yellow-800 rounded-md hover:bg-yellow-200"
									>
										Add Markdown
									</button>
								)}
								{file.hasMarkdown && (
									<button
										type="button"
										onClick={() => setSelectedFileForMarkdown(file)}
										className="px-2 py-1 text-xs bg-green-100 text-green-800 rounded-md hover:bg-green-200"
									>
										Edit Markdown
									</button>
								)}
								{onFileSelect && (
									<button
										type="button"
										onClick={() => onFileSelect(file)}
										className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-md hover:bg-blue-200"
									>
										Select
									</button>
								)}
								<a
									href={file.url}
									target="_blank"
									rel="noopener noreferrer"
									className="text-blue-600 hover:text-blue-800"
								>
									<svg
										className="w-5 h-5"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<title>view</title>
										<path
											strokeLinecap="round"
											strokeLinejoin="round"
											strokeWidth="2"
											d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
										/>
										<path
											strokeLinecap="round"
											strokeLinejoin="round"
											strokeWidth="2"
											d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
										/>
									</svg>
								</a>
							</div>
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
