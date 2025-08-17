import { redirect } from "@tanstack/react-router";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { notifyBugsnag } from "../../../postgres/utils";
import { getSession } from "../auth";
import { openai } from "./common";

export default async function generateTitle(titleName: string) {
	const session = await getSession();
	if (session?.role !== "admin") throw redirect({ to: "/" });
	if (titleName.trim().length === 0)
		throw new Error("generateTitle: Title name cannot be empty");

	const result = await openai.responses.parse({
		model: "gpt-5-mini",
		input: `
You're writing a book to help students pass the ${titleName} exam. Do not include chapters about why or how to take the exam. Structure the book into chapters, each with a title, a brief description, and a pre-chapter question to assess prior knowledge. Do not refer to the chapter in the description. Aim to minimize the number of chapters while ensuring that learning the content in each chapter enables students to pass the exam.
For each chapter, create 1 to 5 unique learning objectives that comprehensively cover the chapter's material. Each learning objective should have a name and a brief description. Aim to minimize the number of objectives while ensuring all content is addressed, and feel free to combine related objectives where appropriate.
When the student has learned all of the learning objectives, they should be able to pass the exam.
Additionally, describe what potential gaps would remain in the student's knowledge after learning all of the learning objectives.
		`,
		temperature: 0.7,
		text: {
			format: zodTextFormat(
				z.object({
					title: z.string(),
					chapters: z.array(
						z.object({
							title: z.string(),
							description: z.string(),
							assessmentQuestion: z.string(),
							learningObjectives: z.array(
								z.object({
									name: z.string(),
									description: z.string(),
								}),
							),
						}),
					),
				}),
				"course_structure",
			),
		},
	});

	const parsed = result.output_parsed;
	if (!parsed) {
		notifyBugsnag("generateTitle: No response from OpenAI");
		throw new Error("generateTitle: No response from OpenAI");
	}

	if (!parsed.title || !parsed.chapters) {
		notifyBugsnag("generateTitle: Missing fields in response");
		throw new Error("generateTitle: Missing title or chapters in response");
	}

	return parsed;
}
