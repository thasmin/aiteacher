interface MetricCardProps {
	title: string;
	value: string | number;
	subtitle?: string;
	trend?: {
		value: number;
		label: string;
	};
}

export function MetricCard({ title, value, subtitle, trend }: MetricCardProps) {
	return (
		<div className="bg-white rounded-lg shadow-sm p-4 border">
			<div className="text-sm text-gray-500 mb-1">{title}</div>
			<div className="text-2xl font-bold">{value}</div>
			{subtitle && <div className="text-sm text-gray-500 mt-1">{subtitle}</div>}
			{trend && (
				<div
					className={`text-sm mt-2 ${trend.value >= 0 ? "text-green-600" : "text-red-600"}`}
				>
					{trend.value >= 0 ? "+" : ""}
					{trend.value}% {trend.label}
				</div>
			)}
		</div>
	);
}
