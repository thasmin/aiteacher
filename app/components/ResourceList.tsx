import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import clsx from "clsx";
import { useState } from "react";
import {
	convertExternalUrlToMarkdown,
	getResources,
} from "../lib/fileServerFns";
import { MarkdownEditor } from "./MarkdownEditor";

const formatFileSize = (bytes: number) => {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const FileIcon = ({ type }: { type: string }) => {
	let icon = (
		<svg
			className="w-6 h-6 text-gray-500"
			fill="none"
			stroke="currentColor"
			viewBox="0 0 24 24"
		>
			<title>document</title>
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="2"
				d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
			/>
		</svg>
	);

	if (type === "pdf") {
		icon = (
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
	} else if (type === "image") {
		icon = (
			<svg
				className="w-6 h-6 text-green-500"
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
	} else if (type === "video") {
		icon = (
			<svg
				className="w-6 h-6 text-purple-500"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
			>
				<title>video</title>
				<path
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
					d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
				/>
			</svg>
		);
	} else if (type === "audio") {
		icon = (
			<svg
				className="w-6 h-6 text-blue-500"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
			>
				<title>audio</title>
				<path
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
					d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
				/>
			</svg>
		);
	} else if (
		type === "presentation" ||
		type === "spreadsheet" ||
		type === "doc"
	) {
		icon = (
			<svg
				className="w-6 h-6 text-blue-600"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
			>
				<title>office document</title>
				<path
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
					d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2"
				/>
			</svg>
		);
	}

	return icon;
};

type Resource = Awaited<ReturnType<typeof getResources>>["resources"][number];
interface ResourceListProps {
	className?: string;
	onResourceSelect?: (resource: Resource) => void;
}

export function ResourceList({
	className,
	onResourceSelect,
}: ResourceListProps) {
	const [selectedResourceForMarkdown, setSelectedResourceForMarkdown] =
		useState<Resource | null>(null);
	const [isConverting, setIsConverting] = useState<number | null>(null);
	const queryClient = useQueryClient();

	const { data, isLoading, isError, error, refetch } = useQuery({
		queryKey: ["userResources"],
		queryFn: () => getResources(),
	});

	const convertUrlMutation = useMutation({
		mutationFn: async (resourceId: number) => {
			return convertExternalUrlToMarkdown({ data: { resourceId } });
		},
		onMutate: (resourceId) => {
			setIsConverting(resourceId);
		},
		onSuccess: (data) => {
			queryClient.invalidateQueries({ queryKey: ["userResources"] });
			setIsConverting(null);
		},
		onError: () => {
			setIsConverting(null);
		},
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
					Error loading resources: {error.message}
				</div>
			</div>
		);
	}

	if (!data?.resources || data.resources.length === 0) {
		return (
			<div className={clsx("p-4", className)}>
				<div className="text-center p-8 text-gray-500">
					No resources uploaded yet
				</div>
			</div>
		);
	}

	if (selectedResourceForMarkdown) {
		return (
			<div className={className}>
				<MarkdownEditor
					resourceId={selectedResourceForMarkdown.resourceId}
					initialMarkdown={selectedResourceForMarkdown.markdownContent || ""}
					onSuccess={() => {
						setSelectedResourceForMarkdown(null);
						refetch();
					}}
					onCancel={() => setSelectedResourceForMarkdown(null)}
				/>
			</div>
		);
	}

	return (
		<div className={clsx("", className)}>
			<div className="border rounded-lg overflow-hidden">
				<div className="divide-y">
					{data.resources.map((resource) => (
						<div
							key={resource.resourceId}
							className="hover:bg-gray-50 transition-colors"
						>
							<div className="p-3 border-b border-gray-100">
								<div className="flex items-center">
									<div className="flex-1 min-w-0">
										<div className="text-md text-green-600 mt-1">
											{resource.externalUrl
												? resource.externalUrl
												: resource.originalName
													? resource.originalName
													: "Unknown Resource"}
										</div>
										<Link
											to="/resource/$id/sections"
											params={{ id: resource.resourceId }}
										>
											{resource.numSections} sections
										</Link>
										<div className="text-sm font-medium text-indigo-700 mt-1">
											{resource.titleName && (
												<span>Title: {resource.titleName} </span>
											)}
											{resource.chapterName && (
												<span className="ml-1">
													{resource.titleName && "• "}
													Chapter {resource.chapterNum}: {resource.chapterName}
												</span>
											)}
											{resource.markdownContent && (
												<div className="text-sm text-gray-700 mt-1 italic">
													Markdown Title:{" "}
													{resource.markdownContent
														.split("\n")[0]
														.trim()
														.substring(2, 100)}
													{resource.markdownContent.split("\n")[0].trim()
														.length > 100 && "..."}
												</div>
											)}
										</div>

										<div className="text-sm text-gray-500 mt-1">
											{new Date(resource.createdAt).toLocaleDateString()}
										</div>
									</div>
									{onResourceSelect && (
										<button
											type="button"
											onClick={() => onResourceSelect(resource)}
											className="px-3 py-1 text-sm bg-blue-100 text-blue-800 rounded-md hover:bg-blue-200 ml-2"
										>
											Select
										</button>
									)}
								</div>
							</div>

							<div className="flex items-center p-3 pl-8 bg-gray-50">
								<div className="mr-3">
									<FileIcon type={resource.contentType} />
								</div>
								<div className="flex-1 min-w-0 text-left">
									<div className="font-medium truncate">
										{resource.originalName}
									</div>
									<div className="text-sm text-gray-500">
										{resource.size && `${formatFileSize(resource.size)}`}
										{resource.externalUrl && (
											<a
												href={resource.externalUrl}
												target="_blank"
												rel="noopener noreferrer"
												className="text-sm text-blue-600 hover:text-blue-800 hover:underline"
											>
												External Link
											</a>
										)}
									</div>
								</div>
								<div className="flex items-center space-x-2">
									{!resource.hasMarkdown && (
										<button
											type="button"
											onClick={() => setSelectedResourceForMarkdown(resource)}
											className="px-2 py-1 text-xs bg-yellow-100 text-yellow-800 rounded-md hover:bg-yellow-200"
										>
											Add Markdown
										</button>
									)}
									{resource.externalUrl && !resource.hasMarkdown && (
										<button
											type="button"
											onClick={() =>
												convertUrlMutation.mutate(resource.resourceId)
											}
											disabled={isConverting === resource.resourceId}
											className={clsx(
												"px-2 py-1 text-xs rounded-md",
												isConverting === resource.resourceId
													? "bg-blue-100 text-blue-400 cursor-not-allowed"
													: "bg-blue-100 text-blue-800 hover:bg-blue-200",
											)}
										>
											{isConverting === resource.resourceId
												? "Converting..."
												: "Convert URL"}
										</button>
									)}
									{resource.hasMarkdown && (
										<button
											type="button"
											onClick={() => setSelectedResourceForMarkdown(resource)}
											className="px-2 py-1 text-xs bg-green-100 text-green-800 rounded-md hover:bg-green-200"
										>
											Edit Markdown
										</button>
									)}
									<a
										href={resource.url}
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
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
