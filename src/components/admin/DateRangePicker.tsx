import dayjs from "dayjs";

interface DateRangePickerProps {
	startDate: Date | null;
	endDate: Date | null;
	onStartDateChange: (date: Date | null) => void;
	onEndDateChange: (date: Date | null) => void;
	presets?: boolean;
}

export function DateRangePicker({
	startDate,
	endDate,
	onStartDateChange,
	onEndDateChange,
	presets = true,
}: DateRangePickerProps) {
	const handlePreset = (days: number) => {
		const end = new Date();
		const start = dayjs().subtract(days, "day").toDate();
		onStartDateChange(start);
		onEndDateChange(end);
	};

	const handleAllTime = () => {
		onStartDateChange(null);
		onEndDateChange(null);
	};

	return (
		<div className="flex flex-wrap items-center gap-2">
			{presets && (
				<div className="flex gap-1">
					<button
						type="button"
						className="px-2 py-1 text-sm border rounded hover:bg-gray-50"
						onClick={() => handlePreset(7)}
					>
						7d
					</button>
					<button
						type="button"
						className="px-2 py-1 text-sm border rounded hover:bg-gray-50"
						onClick={() => handlePreset(30)}
					>
						30d
					</button>
					<button
						type="button"
						className="px-2 py-1 text-sm border rounded hover:bg-gray-50"
						onClick={() => handlePreset(90)}
					>
						90d
					</button>
					<button
						type="button"
						className="px-2 py-1 text-sm border rounded hover:bg-gray-50"
						onClick={handleAllTime}
					>
						All
					</button>
				</div>
			)}
			<div className="flex items-center gap-2">
				<input
					type="date"
					className="border rounded px-2 py-1 text-sm"
					value={startDate ? dayjs(startDate).format("YYYY-MM-DD") : ""}
					onChange={(e) =>
						onStartDateChange(e.target.value ? new Date(e.target.value) : null)
					}
				/>
				<span className="text-gray-500">to</span>
				<input
					type="date"
					className="border rounded px-2 py-1 text-sm"
					value={endDate ? dayjs(endDate).format("YYYY-MM-DD") : ""}
					onChange={(e) =>
						onEndDateChange(e.target.value ? new Date(e.target.value) : null)
					}
				/>
			</div>
		</div>
	);
}
