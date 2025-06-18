export const scoreToGrade = (score: number | null) => {
	if (score === null) return "";
	if (score >= 98) return "A+";
	if (score >= 93) return "A";
	if (score >= 90) return "A-";
	if (score >= 87) return "B+";
	if (score >= 83) return "B";
	if (score >= 80) return "B-";
	if (score >= 77) return "C+";
	if (score >= 73) return "C";
	if (score >= 70) return "C-";
	if (score >= 67) return "D+";
	if (score >= 60) return "D";
	return "F";
};

export const scoreBG = (score: number | null) => {
	if (!score) return "";
	if (score >= 90) return "bg-[#EEFFCB]";
	return "bg-[#FFE8E8]";
};
