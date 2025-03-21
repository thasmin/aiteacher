import DocumentIntelligence, {
	type AnalyzeOperationOutput,
} from "@azure-rest/ai-document-intelligence";
import {
	getLongRunningPoller,
	isUnexpected,
} from "@azure-rest/ai-document-intelligence";
import { AzureKeyCredential } from "@azure/core-auth";
import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import turndown from "turndown";
import openai from "./common";

export const convertUrlToMarkdown = async (url: string) => {
	if (url.endsWith(".pdf")) return await convertPdfToMarkdown(url);
	const resource = await fetch(url);
	const contentType = resource.headers.get("content-type");
	if (contentType?.startsWith("text/html"))
		return await convertHtmlToMarkdown(await resource.text());
	if (contentType?.startsWith("application/pdf"))
		return await convertPdfToMarkdown(url);
};

export const reformatMarkdown = async (markdown: string) => {
	const systemPrompt = `Please reformat the following markdown text to optimize it for retrieval-augmented generation (RAG):
1. Divide the content using second-level (##) headings as natural section breaks
2. Ensure each section contains complete, self-contained information
3. If sections are too long (over 2000 characters), split them further with meaningful subheadings
4. If sections are too short, consider merging related concepts
5. Maintain all original information and context
6. Preserve the hierarchical structure of headings (# for main title, ## for major sections, ### for subsections)
7. Remove any redundant or duplicate content
8. Standardize heading format for consistent retrieval
9. Output just the reformatted markdown. Do not include any other text or formatting`;
	let reformatted = "";
	const stream = await openai.responses.create({
		model: "o3-mini",
		instructions: systemPrompt,
		input: `Please reformat this markdown:\n\n${markdown}`,
		stream: true,
		store: false,
	});
	const types: string[] = [];
	for await (const chunk of stream) {
		if (chunk.type === "response.output_text.delta") reformatted += chunk.delta;
		// if (!types.includes(chunk.type)) {
		// 	types.push(chunk.type);
		// 	console.log("-- chatgpt chunk type:", chunk.type, chunk);
		// }
	}
	return reformatted;
};

const convertHtmlToMarkdown = async (html: string) => {
	try {
		const stripped = html
			.replace(/<style[\s\S]*?<\/style>/g, "")
			.replace(/<script[\s\S]*?<\/script>/g, "");
		console.log("-- fetched html");
		const dom = new JSDOM(stripped);
		console.log("-- loaded into jsdom");
		const readable = new Readability(dom.window.document).parse();
		console.log("-- parsed readability");
		const content = readable?.content;
		const markdown = new turndown().turndown(content);
		console.log("-- created markdown,", markdown.length, "characters");
		const reformatted = await reformatMarkdown(markdown);
		console.log("-- reformatted", reformatted);
		return { title: dom.window.document.title, content: reformatted };
	} catch (error) {
		console.error(error);
		throw new Error(
			`Failed to convert URL to markdown: ${error instanceof Error ? error.message : "Unknown error"}`,
		);
	}
};

const llmWhispererUrl =
	"https://llmwhisperer-api.us-central.unstract.com/api/v2";

const createLLMWhispererJob = async (pdf: ArrayBuffer) => {
	const result = await fetch(`${llmWhispererUrl}/whisper`, {
		method: "POST",
		headers: {
			"unstract-key": process.env.LLMWHISPERER_API_KEY ?? "",
			"Content-Type": "application/octet-stream",
			"Content-Length": pdf.byteLength.toString(),
		},
		body: Buffer.from(pdf),
	}).then((response) => response.json());
	return result.whisper_hash;
};

const isLLMWhispererReady = async (hash: string) => {
	const result = await fetch(
		`${llmWhispererUrl}/whisper-status?whisper_hash=${hash}`,
		{
			method: "GET",
			headers: { "unstract-key": process.env.LLMWHISPERER_API_KEY ?? "" },
		},
	).then((response) => response.json());
	return result.status === "processed";
};

const getLLMWhispererResult = async (hash: string) => {
	const result = await fetch(
		`${llmWhispererUrl}/whisper-retrieve?whisper_hash=${hash}&text_only=true`,
		{
			method: "GET",
			headers: { "unstract-key": process.env.LLMWHISPERER_API_KEY ?? "" },
		},
	);
	return result.text();
};

const convertPdfToMarkdown = async (url: string) => {
	const { AZURE_DOCINTEL_ENDPOINT, AZURE_DOCINTEL_KEY1 } = process.env;
	if (!AZURE_DOCINTEL_ENDPOINT || !AZURE_DOCINTEL_KEY1)
		throw new Error("Missing Azure DocIntel credentials");
	const client = DocumentIntelligence(
		AZURE_DOCINTEL_ENDPOINT,
		new AzureKeyCredential(AZURE_DOCINTEL_KEY1),
	);
	const initialResponse = await client
		.path("/documentModels/{modelId}:analyze", "prebuilt-layout")
		.post({
			contentType: "application/json",
			body: { urlSource: url },
		});
	if (isUnexpected(initialResponse)) throw initialResponse.body.error;
	const poller = getLongRunningPoller(client, initialResponse);
	const body = (await poller.pollUntilDone()).body as AnalyzeOperationOutput;
	const paragraphs = body.analyzeResult?.paragraphs;
	if (!paragraphs) throw new Error("Expected paragraphs in the result.");
	const ignoredSectionTypes = ["pageHeader", "pageFooter", "pageNumber"];
	const relevant = paragraphs?.filter(
		(p) => !ignoredSectionTypes.includes(p.role ?? ""),
	);
	const content: string[] = [];
	let title = "";
	for (const p of relevant) {
		if (p.role === "title") {
			title = p.content;
		} else if (p.role === "sectionHeading") {
			content.push(`# ${title}`);
			content.push(`## ${p.content}`);
		} else if (!p.role || p.role.length === 0) {
			content.push(p.content);
		} else {
			console.error("Unexpected role:", p);
		}
	}
	const reformatted = await reformatMarkdown(content.join("\n"));
	return {
		title: paragraphs?.find((p) => p.role === "title")?.content ?? "",
		content: reformatted,
	};

	/*
	try {
		// const whisperHash = await createLLMWhispererJob(pdf);
		const whisperHash = "3561d79f|289aa80110a21d614d2658b77b8875bf";
		while (!(await isLLMWhispererReady(whisperHash))) {
			await new Promise((resolve) => setTimeout(resolve, 1000));
		}
		const content = await getLLMWhispererResult(whisperHash);
		console.log("-- content", content);
		return { title: "PDF", content };
	} catch (error) {
		console.error(error);
		throw new Error(
			`Failed to convert PDF to markdown: ${error instanceof Error ? error.message : "Unknown error"}`,
		);
	}
	*/
};
