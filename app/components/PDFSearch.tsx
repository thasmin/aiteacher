import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { searchPDFs, type SearchPDFResult } from "../lib/fileServerFns";
import clsx from "clsx";

export function PDFSearch() {
	const [query, setQuery] = useState("");
	const [searchResults, setSearchResults] = useState<SearchPDFResult[]>([]);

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

	// Truncate text to show a preview
	const truncateText = (text: string, maxLength = 200) => {
		if (text.length <= maxLength) return text;
		return `${text.substring(0, maxLength)}...`;
	};

	// Highlight search terms in results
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
						placeholder="Search your PDFs..."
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

			{searchResults.length > 0 ? (
				<div className="space-y-4">
					<h2 className="text-lg font-medium">Search Results</h2>
					<div className="divide-y divide-gray-200">
						{searchResults.map((result) => (
							<div key={result.id} className="py-4">
								<div className="flex justify-between items-start">
									<h3 className="text-md font-medium">{result.originalName}</h3>
									<span className="text-sm text-gray-500">
										Relevance: {Math.round(result.similarity * 100)}%
									</span>
								</div>
								<div className="mt-1 text-sm text-gray-600">
									{highlightText(truncateText(result.contentText), query)}
								</div>
								<div className="mt-2">
									<a
										href={result.url}
										target="_blank"
										rel="noopener noreferrer"
										className="text-blue-600 hover:underline text-sm"
									>
										View PDF
									</a>
								</div>
							</div>
						))}
					</div>
				</div>
			) : (
				searchMutation.isSuccess && (
					<div className="text-center py-4 text-gray-500">
						No matching results found.
					</div>
				)
			)}
		</div>
	);
}
