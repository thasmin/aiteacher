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

export const stripedBorderStyle = (color: string) => {
	const colorMap = {
		golden: "#FFBB21",
		orchid: "#EB91E2",
		coral: "#FF928C",
		blush: "#FAB2B6",
		petal: "#FDDFEB",
		mist: "#C6DCE2",
		sage: "#91C7AD",
		teal: "#7DBEB0",
		sky: "#71BBD1",
		"sky-dark": "#3790AA",
		lilac: "#A8A9F0",
		mint: "#B8E3D8",
		"gray-light": "#CED4DA",
		"gray-dark": "#6C757D",
		apricot: "#FFA552",
		caramel: "#A9745B",
	};
	return {
		background: `repeating-linear-gradient(45deg,${colorMap[color] ?? color}80 0 10px,#fdf6f0 10px 20px)`,
	};
};
