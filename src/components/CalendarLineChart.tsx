import { linearGradientDef } from "@nivo/core";
import { Line } from "@nivo/line";
import { useSyncExternalStore } from "react";

interface Props {
	historyData: { x: Date; y: number }[];
	totalLOs: number;
	targetDate: Date | null;
}

const CalendarLineChart: React.FC<Props> = ({
	historyData,
	totalLOs,
	targetDate,
}) => {
	type Writeable<T> = { -readonly [P in keyof T]: T[P] };
	const markers: Writeable<React.ComponentProps<typeof Line>["markers"]> = [];
	if (targetDate) {
		markers.push({
			axis: "x",
			value: new Date(),
			lineStyle: { stroke: "#666666", strokeWidth: 2 },
			legend: "Today",
			legendPosition: "right",
			legendOrientation: "vertical",
			textStyle: {
				fill: "#666666",
				fontSize: 12,
				fontWeight: "bold",
			},
		});
		markers.push({
			axis: "x",
			value: targetDate,
			lineStyle: { stroke: "#91C7AD", strokeWidth: 2 },
			legend: "Goal Date",
			legendPosition: "right",
			legendOrientation: "vertical",
			textStyle: {
				fill: "#91C7AD",
				fontSize: 12,
				fontWeight: "bold",
			},
		});
	}

	// Use useSyncExternalStore to handle window resize for chart width - max 688px
	const subscribe = (callback: () => void) => {
		window.addEventListener("resize", callback);
		return () => window.removeEventListener("resize", callback);
	};
	const getSnapshot = () =>
		Math.min(document.getElementById("top-card")?.clientWidth ?? 688, 688);
	const getServerSnapshot = () => 688;
	const chartWidth = Math.min(
		document.getElementById("top-card")?.clientWidth ?? 688,
		688,
	);
	useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

	if (chartWidth === 0) return null;

	return (
		<Line
			data={[
				{ id: "Lessons", data: historyData },
				{
					id: "Target",
					data: historyData.map(({ x }) => ({ x, y: totalLOs })),
				},
			]}
			margin={{ top: 20, right: 20, bottom: 40, left: 50 }}
			height={180}
			width={chartWidth}
			animate
			yScale={{ type: "linear", nice: true }}
			axisLeft={{
				legend: "Lessons",
				legendPosition: "middle",
				legendOffset: -40,
				tickValues: 6,
			}}
			xScale={{ type: "time" }}
			axisBottom={{
				format: (val) => val.toLocaleDateString(),
				tickValues: 6,
				legendPosition: "middle",
				legendOffset: 26,
			}}
			curve="basis"
			enableSlices="x"
			defs={[
				linearGradientDef("area", [
					{ offset: 0, color: "#71BBD1", opacity: 1.0 },
					{ offset: 100, color: "#71BBD1", opacity: 0.25 },
				]),
				{
					id: "transparent",
					type: "linearGradient",
					colors: [{ offset: 0, color: "#ffffff", opacity: 0.0 }],
				},
			]}
			enableArea
			fill={[
				{ match: { id: "Lessons" }, id: "area" },
				{ match: { id: "Target" }, id: "transparent" },
			]}
			colors={["#71BBD1", "#cccccc"]}
			lineWidth={3}
			areaOpacity={0.2}
			enablePoints={false}
			markers={markers}
		/>
	);
};

export default CalendarLineChart;
