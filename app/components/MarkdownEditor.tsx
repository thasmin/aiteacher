import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addMarkdownToPdf } from "../lib/fileServerFns";
import clsx from "clsx";

interface MarkdownEditorProps {
	resourceId: number;
	resourceTitle: string;
	initialMarkdown?: string;
	onSuccess?: () => void;
	onCancel?: () => void;
}

export function MarkdownEditor({
	resourceId,
	resourceTitle,
	initialMarkdown = "",
	onSuccess,
	onCancel,
}: MarkdownEditorProps) {
	const [markdown, setMarkdown] = useState(initialMarkdown);
	const queryClient = useQueryClient();
	const isEditing = initialMarkdown !== "";

	const saveMarkdownMutation = useMutation({
		mutationFn: async () => {
			return addMarkdownToPdf({ data: { resourceId, markdown } });
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["userResources"] });
			if (onSuccess) onSuccess();
		},
	});

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (markdown.trim()) {
			saveMarkdownMutation.mutate();
		}
	};

	return (
		<div className="bg-white rounded-lg shadow-md p-6">
			<h2 className="text-lg font-medium mb-2">
				{isEditing
					? `Edit Markdown for "${resourceTitle}"`
					: `Add Markdown for "${resourceTitle}"`}
			</h2>
			<p className="text-gray-500 mb-4 text-sm">
				Please {isEditing ? "edit" : "add"} markdown content that describes this
				resource. This will be used for searching and context.
			</p>

			<form onSubmit={handleSubmit}>
				<div className="mb-4">
					<textarea
						value={markdown}
						onChange={(e) => setMarkdown(e.target.value)}
						placeholder="# Title of the document

## Main topics
- Topic 1
- Topic 2

## Summary
This document covers..."
						className="w-full h-64 p-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none font-mono"
						required
					/>
				</div>

				<div className="flex justify-end space-x-2">
					{onCancel && (
						<button
							type="button"
							onClick={onCancel}
							className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
						>
							Cancel
						</button>
					)}
					<button
						type="submit"
						disabled={!markdown.trim() || saveMarkdownMutation.isPending}
						className={clsx(
							"px-4 py-2 rounded-md font-medium transition-colors",
							markdown.trim() && !saveMarkdownMutation.isPending
								? "bg-blue-600 hover:bg-blue-700 text-white"
								: "bg-gray-300 text-gray-500 cursor-not-allowed",
						)}
					>
						{saveMarkdownMutation.isPending ? "Saving..." : "Save Markdown"}
					</button>
				</div>

				{saveMarkdownMutation.isError && (
					<div className="mt-4 bg-red-50 p-3 rounded-md text-red-500">
						{saveMarkdownMutation.error instanceof Error
							? saveMarkdownMutation.error.message
							: "An error occurred"}
					</div>
				)}
			</form>
		</div>
	);
}
