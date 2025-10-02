export const scoreBG = (score: number | null) => {
	if (!score) return "";
	if (score >= 90) return "bg-[#EEFFCB]";
	return "bg-[#FFE8E8]";
};

export const properCase = (str: string) => {
	return str
		.split(" ")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
		.join(" ");
};
