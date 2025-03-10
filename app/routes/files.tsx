import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { loadUser } from "../lib/serverFns";
import { FileUploader } from "../components/FileUploader";
import { FileList } from "../components/FileList";
import { PDFSearch } from "../components/PDFSearch";
import { MarkdownEditor } from "../components/MarkdownEditor";
import { createFileRoute } from "@tanstack/react-router";
import Layout from "../components/Layout";
import type { UploadFileResult } from "../lib/fileServerFns";

export const Route = createFileRoute("/files")({
	component: FilesPage,
});

function FilesPage() {
	const [uploadSuccess, setUploadSuccess] = useState<boolean>(false);
	const [lastUploadedFile, setLastUploadedFile] = useState<
		UploadFileResult["file"] | null
	>(null);
	const [markdownNeeded, setMarkdownNeeded] = useState<boolean>(false);
	const [uploadedFileId, setUploadedFileId] = useState<number | null>(null);
	const [resourceTitle, setResourceTitle] = useState<string>("");

	const { data: userData, isLoading: userLoading } = useQuery({
		queryKey: ["user"],
		queryFn: () => loadUser(),
	});

	const handleUploadSuccess = (response: UploadFileResult) => {
		setUploadSuccess(true);
		setLastUploadedFile(response.file);

		if (response.markdownNeeded) {
			setMarkdownNeeded(true);
			setUploadedFileId(response.resourceId);
		}

		// Get the resource title for display
		setResourceTitle(response.file.originalName.replace(/\.\w+$/, ""));

		// Reset success message after 5 seconds
		setTimeout(() => {
			setUploadSuccess(false);
		}, 5000);
	};

	const handleUploadError = (error: Error) => {
		console.error("Upload error:", error);
	};

	if (userLoading) {
		return (
			<div className="flex justify-center items-center min-h-screen">
				<div className="animate-spin h-8 w-8 border-4 border-blue-500 rounded-full border-t-transparent" />
			</div>
		);
	}

	// If user is not logged in, show login message
	if (!userData?.user) {
		return (
			<div className="max-w-4xl mx-auto mt-8">
				<div className="bg-yellow-50 p-4 rounded-md">
					<div className="flex">
						<div className="flex-shrink-0">
							<svg
								className="h-5 w-5 text-yellow-400"
								viewBox="0 0 20 20"
								fill="currentColor"
								aria-hidden="true"
							>
								<path
									fillRule="evenodd"
									d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z"
									clipRule="evenodd"
								/>
							</svg>
						</div>
						<div className="ml-3">
							<h3 className="text-sm font-medium text-yellow-800">
								Login Required
							</h3>
							<div className="mt-2 text-sm text-yellow-700">
								<p>
									Please{" "}
									<a href="/login" className="font-medium underline">
										login
									</a>{" "}
									to upload and manage files.
								</p>
							</div>
						</div>
					</div>
				</div>
			</div>
		);
	}

	return (
		<Layout>
			<div className="max-w-4xl mx-auto">
				<div className="flex justify-between items-center mb-8">
					<h1 className="text-2xl font-bold">Resources & File Management</h1>
				</div>

				<div className="bg-white rounded-lg shadow-sm p-6 mb-8">
					<h2 className="text-lg font-medium mb-4">Upload New Resource</h2>

					{uploadSuccess && (
						<div className="mb-4 bg-green-50 p-4 rounded-md">
							<div className="flex">
								<div className="flex-shrink-0">
									<svg
										className="h-5 w-5 text-green-400"
										viewBox="0 0 20 20"
										fill="currentColor"
									>
										<title>check</title>
										<path
											fillRule="evenodd"
											d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
											clipRule="evenodd"
										/>
									</svg>
								</div>
								<div className="ml-3">
									<p className="text-sm font-medium text-green-800">
										Successfully uploaded resource:{" "}
										<span className="font-bold">{resourceTitle}</span>
									</p>
									<p className="text-sm text-green-700">
										File: {lastUploadedFile?.originalName}
									</p>
									{markdownNeeded && (
										<p className="text-sm text-green-700 mt-1">
											Add markdown content to make this resource searchable.
										</p>
									)}
								</div>
							</div>
						</div>
					)}

					<FileUploader
						onSuccess={handleUploadSuccess}
						onError={handleUploadError}
						accept="*"
						maxSizeMB={25}
					/>
				</div>

				{markdownNeeded && uploadedFileId && lastUploadedFile && (
					<div className="bg-white rounded-lg shadow-sm p-6 mb-8">
						<h2 className="text-lg font-medium mb-4">
							Add Markdown for {resourceTitle}
						</h2>
						<p className="text-gray-500 mb-4 text-sm">
							Add markdown content to make this resource searchable. This is
							optional for non-PDF resources.
						</p>
						<MarkdownEditor
							resourceId={uploadedFileId}
							resourceTitle={resourceTitle}
							onSuccess={() => {
								setMarkdownNeeded(false);
								setUploadedFileId(null);
							}}
						/>
					</div>
				)}

				<div className="bg-white rounded-lg shadow-sm p-6 mb-8">
					<h2 className="text-lg font-medium mb-4">Search Resources</h2>
					<PDFSearch />
				</div>

				<div className="bg-white rounded-lg shadow-sm p-6">
					<h2 className="text-lg font-medium mb-4">Your Resources</h2>
					<FileList />
				</div>
			</div>
		</Layout>
	);
}
