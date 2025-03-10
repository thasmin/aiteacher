import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { searchPDFs, type SearchPDFResult } from "../lib/fileServerFns";
import clsx from "clsx";

export function PDFSearch() {
	const [query, setQuery] = useState("");
	const [searchResults, setSearchResults] = useState<SearchPDFResult>({
		sections: [],
		resources: [],
	});

	const searchMutation = useMutation({
		mutationFn: async (searchQuery: string) => {
			return searchPDFs({ data: { query: searchQuery } });
		},
		onSuccess: (data) => {
			setSearchResults(data.results);
		},
		onError: (error: Error) => {
			console.error("Search error:", error);
		},
	});

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (query.trim()) {
			searchMutation.mutate(query);
		}
	};

	const truncateText = (text: string, maxLength = 200) => {
		if (text.length <= maxLength) return text;
		return `${text.substring(0, maxLength)}...`;
	};

	const highlightText = (text: string, searchTerm: string) => {
		if (!searchTerm || !text) return text;

		const regex = new RegExp(`(${searchTerm})`, "gi");
		const parts = text.split(regex);

		return parts.map((part, i) =>
			regex.test(part) ? (
				<mark key={i} className="bg-yellow-200">
					{part}
				</mark>
			) : (
				part
			),
		);
	};

	return (
		<div className="w-full">
			<form onSubmit={handleSubmit} className="mb-6">
				<div className="flex gap-2">
					<input
						type="text"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="Search your resources..."
						className="flex-1 border border-gray-300 rounded-md px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
					<button
						type="submit"
						disabled={!query.trim() || searchMutation.isPending}
						className={clsx(
							"px-4 py-2 rounded-md font-medium transition-colors",
							query.trim() && !searchMutation.isPending
								? "bg-blue-600 hover:bg-blue-700 text-white"
								: "bg-gray-300 text-gray-500 cursor-not-allowed",
						)}
					>
						{searchMutation.isPending ? "Searching..." : "Search"}
					</button>
				</div>
			</form>

			{searchMutation.isPending && (
				<div className="text-center py-4">
					<div className="inline-block animate-spin h-6 w-6 border-2 border-blue-500 rounded-full border-t-transparent" />
					<p className="mt-2 text-gray-500">Searching your documents...</p>
				</div>
			)}

			{searchMutation.isError && (
				<div className="bg-red-50 p-4 rounded-md mb-4">
					<div className="flex">
						<div className="flex-shrink-0">
							<svg
								className="h-5 w-5 text-red-400"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<title>error</title>
								<path
									fillRule="evenodd"
									d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
									clipRule="evenodd"
								/>
							</svg>
						</div>
						<div className="ml-3">
							<h3 className="text-sm font-medium text-red-800">Error</h3>
							<div className="mt-2 text-sm text-red-700">
								<p>{searchMutation.error.message}</p>
							</div>
						</div>
					</div>
				</div>
			)}

			{searchResults.sections.length > 0 ||
			searchResults.resources.length > 0 ? (
				<div className="space-y-4">
					<h2 className="text-lg font-medium">Search Results</h2>

					{searchResults.sections.length > 0 && (
						<div>
							<h3 className="text-md font-medium mb-2">Section Results</h3>
							<div className="divide-y divide-gray-200">
								{searchResults.sections.map((section) => (
									<div key={`section-${section.sectionId}`} className="py-4">
										<div className="flex justify-between items-start">
											<div>
												<h3 className="text-md font-medium">
													{section.originalName}
												</h3>
												<div className="text-sm text-blue-600 mt-1">
													Section: {section.title}
												</div>
											</div>
											<span className="text-sm text-gray-500">
												Relevance: {Math.round(section.similarity * 100)}%
											</span>
										</div>
										<div className="mt-2 text-sm text-gray-600 border-l-2 border-gray-200 pl-3">
											{highlightText(truncateText(section.content), query)}
										</div>
										<div className="mt-2">
											{section.url && (
												<a
													href={section.url}
													target="_blank"
													rel="noopener noreferrer"
													className="text-blue-600 hover:underline text-sm"
												>
													View File
												</a>
											)}
										</div>
									</div>
								))}
							</div>
						</div>
					)}

					{searchResults.resources.length > 0 && (
						<div>
							<h3 className="text-md font-medium mb-2">Resource Results</h3>
							<div className="divide-y divide-gray-200">
								{searchResults.resources.map((resource) => (
									<div key={`resource-${resource.resourceId}`} className="py-4">
										<div className="flex justify-between items-start">
											<div>
												<h3 className="text-md font-medium">
													{resource.resourceTitle}
												</h3>
											</div>
											<span className="text-sm text-gray-500">
												Relevance: {Math.round(resource.similarity * 100)}%
											</span>
										</div>
										<div className="mt-2 text-sm text-gray-600 border-l-2 border-gray-200 pl-3">
											{highlightText(
												truncateText(resource.markdownContent || ""),
												query,
											)}
										</div>
										<div className="mt-2">
											{resource.url && (
												<a
													href={resource.url}
													target="_blank"
													rel="noopener noreferrer"
													className="text-blue-600 hover:underline text-sm mr-3"
												>
													View File
												</a>
											)}
											{resource.externalUrl && (
												<a
													href={resource.externalUrl}
													target="_blank"
													rel="noopener noreferrer"
													className="text-green-600 hover:underline text-sm"
												>
													External Link
												</a>
											)}
										</div>
									</div>
								))}
							</div>
						</div>
					)}
				</div>
			) : searchMutation.isSuccess ? (
				<div className="text-center p-4 text-gray-500">
					No results found for "{query}"
				</div>
			) : null}
		</div>
	);
}
