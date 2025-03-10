import { useState, useRef, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { uploadFile, type UploadFileResult } from "../lib/fileServerFns";
import { getTitles, getChaptersByTitle } from "../lib/serverFns";
import clsx from "clsx";

interface FileUploaderProps {
	onSuccess?: (response: UploadFileResult) => void;
	onError?: (error: Error) => void;
	className?: string;
	multiple?: boolean;
	accept?: string;
	maxSizeMB?: number;
}

export function FileUploader({
	onSuccess,
	onError,
	className,
	multiple = false,
	accept = "application/pdf",
	maxSizeMB = 10,
}: FileUploaderProps) {
	const [isDragging, setIsDragging] = useState(false);
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [resourceTitle, setResourceTitle] = useState<string>("");
	const [description, setDescription] = useState<string>("");
	const [externalUrl, setExternalUrl] = useState<string>("");
	const [selectedTitleId, setSelectedTitleId] = useState<number | null>(null);
	const [selectedChapterId, setSelectedChapterId] = useState<number | null>(
		null,
	);
	const [availableChapters, setAvailableChapters] = useState<
		{ id: number; name: string }[]
	>([]);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const maxSizeBytes = maxSizeMB * 1024 * 1024;

	// Fetch titles
	const { data: titlesData } = useQuery({
		queryKey: ["titles"],
		queryFn: () => getTitles(),
	});

	// Fetch chapters when a title is selected
	const { data: chaptersData, refetch: refetchChapters } = useQuery({
		queryKey: ["chapters", selectedTitleId],
		queryFn: () =>
			selectedTitleId
				? getChaptersByTitle({ data: selectedTitleId })
				: Promise.resolve({ chapters: [] }),
		enabled: !!selectedTitleId,
	});

	// Reset chapters when title changes
	useEffect(() => {
		setSelectedChapterId(null);
		if (selectedTitleId) {
			refetchChapters();
		}
	}, [selectedTitleId, refetchChapters]);

	const uploadMutation = useMutation({
		mutationFn: async (file: File) => {
			const formData = new FormData();
			formData.append("file", file);
			formData.append("resourceTitle", resourceTitle);
			formData.append("description", description);
			formData.append("externalUrl", externalUrl);

			if (selectedTitleId) {
				formData.append("titleId", selectedTitleId.toString());
			}

			if (selectedChapterId) {
				formData.append("chapterId", selectedChapterId.toString());
			}

			return uploadFile({ data: formData });
		},
		onSuccess: (data) => {
			setSelectedFile(null);
			setResourceTitle("");
			setDescription("");
			setExternalUrl("");
			setSelectedTitleId(null);
			setSelectedChapterId(null);
			if (onSuccess) onSuccess(data);
		},
		onError: (error: Error) => {
			if (onError) onError(error);
		},
	});

	const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		const files = event.target.files;
		if (files && files.length > 0) {
			handleFileSelection(files[0]);
		}
	};

	const handleFileSelection = (file: File) => {
		if (file.size > maxSizeBytes) {
			alert(`File size exceeds the maximum limit of ${maxSizeMB}MB`);
			return;
		}
		setSelectedFile(file);
	};

	const handleDragOver = (e: React.DragEvent<HTMLButtonElement>) => {
		e.preventDefault();
		setIsDragging(true);
	};

	const handleDragLeave = (e: React.DragEvent<HTMLButtonElement>) => {
		e.preventDefault();
		setIsDragging(false);
	};

	const handleDrop = (e: React.DragEvent<HTMLButtonElement>) => {
		e.preventDefault();
		setIsDragging(false);
		const files = e.dataTransfer.files;
		if (files && files.length > 0) {
			handleFileSelection(files[0]);
		}
	};

	const handleUpload = () => {
		if (
			selectedFile &&
			resourceTitle.trim() &&
			(selectedTitleId || selectedChapterId)
		) {
			uploadMutation.mutate(selectedFile);
		}
	};

	const triggerFileInput = () => {
		fileInputRef.current?.click();
	};

	return (
		<div className={className}>
			<button
				type="button"
				className={clsx(
					"w-full border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors",
					isDragging
						? "border-blue-500 bg-blue-50"
						: "border-gray-300 hover:border-gray-400",
					"mb-4",
				)}
				onDragOver={handleDragOver}
				onDragLeave={handleDragLeave}
				onDrop={handleDrop}
				onClick={triggerFileInput}
			>
				<input
					type="file"
					onChange={handleFileChange}
					className="hidden"
					accept={accept}
					multiple={multiple}
					ref={fileInputRef}
				/>
				<div className="flex flex-col items-center justify-center py-4">
					<svg
						className="w-10 h-10 text-gray-400 mb-3"
						fill="none"
						stroke="currentColor"
						viewBox="0 0 24 24"
					>
						<title>upload</title>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth="2"
							d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
						/>
					</svg>
					<p className="mb-2 text-sm text-gray-500">
						<span className="font-semibold">Click to upload</span> or drag and
						drop
					</p>
					<p className="text-xs text-gray-500">Max file size: {maxSizeMB}MB</p>
				</div>
			</button>

			{selectedFile && (
				<div className="mb-4">
					<div className="flex items-center justify-between bg-gray-100 p-3 rounded mb-3">
						<div className="flex items-center">
							<div className="text-sm truncate max-w-xs">
								<div className="font-medium">{selectedFile.name}</div>
								<div className="text-gray-500 text-xs">
									{(selectedFile.size / 1024).toFixed(2)} KB
								</div>
							</div>
						</div>
						<button
							type="button"
							onClick={(e) => {
								e.stopPropagation();
								setSelectedFile(null);
							}}
							className="text-red-500 hover:text-red-700"
						>
							<svg
								className="w-5 h-5"
								fill="none"
								stroke="currentColor"
								viewBox="0 0 24 24"
							>
								<title>remove</title>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth="2"
									d="M6 18L18 6M6 6l12 12"
								/>
							</svg>
						</button>
					</div>

					<div className="mb-3">
						<label
							htmlFor="title-select"
							className="block text-sm font-medium text-gray-700 mb-1"
						>
							Select Title <span className="text-red-500">*</span>
						</label>
						<select
							id="title-select"
							value={selectedTitleId || ""}
							onChange={(e) =>
								setSelectedTitleId(
									e.target.value ? Number(e.target.value) : null,
								)
							}
							className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
							required
						>
							<option value="">-- Select a Title --</option>
							{titlesData?.titles?.map((title) => (
								<option key={title.id} value={title.id}>
									{title.name} - {title.author}
								</option>
							))}
						</select>
					</div>

					{selectedTitleId && chaptersData?.chapters?.length > 0 && (
						<div className="mb-3">
							<label
								htmlFor="chapter-select"
								className="block text-sm font-medium text-gray-700 mb-1"
							>
								Select Chapter (optional)
							</label>
							<select
								id="chapter-select"
								value={selectedChapterId || ""}
								onChange={(e) =>
									setSelectedChapterId(
										e.target.value ? Number(e.target.value) : null,
									)
								}
								className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
							>
								<option value="">-- Select a Chapter --</option>
								{chaptersData?.chapters.map((chapter) => (
									<option key={chapter.id} value={chapter.id}>
										{chapter.num}. {chapter.name}
									</option>
								))}
							</select>
						</div>
					)}

					<div className="mb-3">
						<label
							htmlFor="resource-title"
							className="block text-sm font-medium text-gray-700 mb-1"
						>
							Resource Title <span className="text-red-500">*</span>
						</label>
						<input
							type="text"
							id="resource-title"
							value={resourceTitle}
							onChange={(e) => setResourceTitle(e.target.value)}
							className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
							placeholder="Enter a title for this resource"
							required
						/>
					</div>

					<div className="mb-3">
						<label
							htmlFor="resource-description"
							className="block text-sm font-medium text-gray-700 mb-1"
						>
							Description (optional)
						</label>
						<textarea
							id="resource-description"
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
							placeholder="Enter a description for this resource"
							rows={3}
						/>
					</div>

					<div className="mb-3">
						<label
							htmlFor="external-url"
							className="block text-sm font-medium text-gray-700 mb-1"
						>
							External URL (optional)
						</label>
						<input
							type="url"
							id="external-url"
							value={externalUrl}
							onChange={(e) => setExternalUrl(e.target.value)}
							className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
							placeholder="https://example.com/resource"
						/>
					</div>
				</div>
			)}

			<button
				type="button"
				onClick={handleUpload}
				disabled={
					!selectedFile ||
					!resourceTitle.trim() ||
					(!selectedTitleId && !selectedChapterId) ||
					uploadMutation.isPending
				}
				className={clsx(
					"w-full py-2 px-4 rounded-md font-medium transition-colors",
					selectedFile &&
						resourceTitle.trim() &&
						(selectedTitleId || selectedChapterId)
						? "bg-blue-600 hover:bg-blue-700 text-white"
						: "bg-gray-300 text-gray-500 cursor-not-allowed",
				)}
			>
				{uploadMutation.isPending ? (
					<span className="flex items-center justify-center">
						<svg
							className="animate-spin -ml-1 mr-2 h-4 w-4 text-white"
							fill="none"
							viewBox="0 0 24 24"
						>
							<title>uploading</title>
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
						Uploading...
					</span>
				) : (
					"Upload"
				)}
			</button>

			{uploadMutation.isError && (
				<div className="text-red-500 mt-2 text-sm">
					{uploadMutation.error.message}
				</div>
			)}
		</div>
	);
}
