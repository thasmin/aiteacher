export const scoreToGrade = (score: number | null) => {
	if (score === null) return "";
	if (score >= 90) return "A";
	if (score >= 80) return "B";
	if (score >= 70) return "C";
	if (score >= 60) return "D";
	return "F";
};

export const getChapterContent = async (chapter: {
	titleId: number;
	num: number;
}) => {
	const contentFile = Bun.file(
		`./src/titles/${chapter.titleId}/${chapter.num}.md`,
	);
	return (await contentFile.exists()) ? await contentFile.text() : null;
};
