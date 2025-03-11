import { useQuery } from "@tanstack/react-query";
import { loadUser } from "../lib/serverFns";
import { FileUploader } from "../components/FileUploader";
import { ResourceList } from "../components/ResourceList";
import { PDFSearch } from "../components/PDFSearch";
import { createFileRoute, Link } from "@tanstack/react-router";
import Layout from "../components/Layout";

export const Route = createFileRoute("/resources")({
	component: FilesPage,
});

function FilesPage() {
	const { data: userData, isLoading: userLoading } = useQuery({
		queryKey: ["user"],
		queryFn: () => loadUser(),
	});

	const handleUploadSuccess = () => {
		console.log("success");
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
									<Link to="/login" className="font-medium underline">
										login
									</Link>{" "}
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

					<FileUploader
						onSuccess={handleUploadSuccess}
						onError={handleUploadError}
						accept="*"
						maxSizeMB={25}
					/>
				</div>

				<div className="bg-white rounded-lg shadow-sm p-6 mb-8">
					<h2 className="text-lg font-medium mb-4">Search Resources</h2>
					<PDFSearch />
				</div>

				<div className="bg-white rounded-lg shadow-sm p-6">
					<h2 className="text-lg font-medium mb-4">Your Resources</h2>
					<ResourceList />
				</div>
			</div>
		</Layout>
	);
}
