import { createFileRoute } from "@tanstack/react-router";
import { FileUploader } from "../components/FileUploader";
import Layout from "../components/Layout";

export const Route = createFileRoute("/resources_/upload")({
	component: RouteComponent,
});

function RouteComponent() {
	const handleUploadSuccess = () => {
		console.log("success");
	};

	const handleUploadError = (error: Error) => {
		console.error("Upload error:", error);
	};

	return (
		<Layout>
			<div className="max-w-4xl mx-auto">
				<h1 className="text-2xl font-bold mb-4">Upload New Resource</h1>
				<FileUploader
					onSuccess={handleUploadSuccess}
					onError={handleUploadError}
					accept="*"
					maxSizeMB={25}
				/>
			</div>
		</Layout>
	);
}
