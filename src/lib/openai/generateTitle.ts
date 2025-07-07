import { redirect } from "@tanstack/react-router";
import { getSession } from "../auth";
import { latitude } from "./common";

export interface Title {
	title: string;
	chapters: {
		title: string;
		description: string;
		assessmentQuestion: string;
		learningObjectives: {
			name: string;
			description: string;
		}[];
	}[];
}
export default async function generateTitle(titleName: string) {
	const session = await getSession();
	if (session?.role !== "admin") throw redirect({ to: "/" });
	if (titleName.trim().length === 0)
		throw new Error("generateTitle: Title name cannot be empty");
	const result = await latitude.prompts.run("generate-title", {
		parameters: { exam_title: titleName },
	});
	if (result?.response.streamType !== "object")
		throw new Error("generateTitle: No response from Latitude");
	return result.response.object as Title;
}
