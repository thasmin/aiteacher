import { Link, createFileRoute } from "@tanstack/react-router";
import { FileUploader } from "../../components/FileUploader";
import Layout from "../../components/Layout";

export const Route = createFileRoute("/admin/resources_/upload")({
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
				<div className="flex justify-between items-center mb-4">
					<h1 className="text-2xl font-bold mb-4">Upload New Resource</h1>
					<Link to="/admin/resources" className="border rounded p-1">
						Back
					</Link>
				</div>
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
