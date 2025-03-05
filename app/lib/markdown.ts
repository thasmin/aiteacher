export function splitMarkdownBySecondHeading(
	markdown: string,
): Array<{ title: string; content: string }> {
	if (!markdown.trim()) return [];

	const lines = markdown.split("\n");

	const sections: Array<{ title: string; content: string }> = [];

	let heading1 = "";
	let currentTitle = "";
	let currentContent: string[] = [];

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];

		if (line.trim().startsWith("# ")) {
			heading1 = line.trim().substring(2);
			continue;
		}

		if (line.trim().startsWith("## ")) {
			if (currentContent.length > 0) {
				sections.push({
					title: currentTitle,
					content: `# ${heading1}\n\n${currentContent.join("\n")}`,
				});
			}
			currentTitle = line.trim().substring(3);
			currentContent = [];
			continue;
		}

		currentContent.push(line);
	}

	if (currentContent.length > 0) {
		sections.push({
			title: currentTitle,
			content: `# ${heading1}\n\n${currentContent.join("\n")}`,
		});
	}

	return sections;
}
