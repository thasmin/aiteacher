import { z } from "zod";
import { DEFAULT_LLM_CONFIG, llmParse, llmStream } from "./llm";

const parseEvaluation = llmParse({
	name: "create-evaluation",
	config: DEFAULT_LLM_CONFIG,
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
Your student is trying to learn the learning objective "{{loName}}"
which is defined as "{{loDescription}}".
They were asked some questions to test their knowledge of the learning objective.
{{answerDescriptions}}
Please give an score from 60 to 100 that represents their knowledge of the learning objective.
To create this score, each correct multiple choice question is scored as 100 and each incorrect multiple choice question is scored as 60.
Combine the scores of each multiple choice question and short answer question to create the final score.
Short answer questions should count five times towards the final score.
Please create a lesson with the information necessary to master the learning objective. The lesson should be directed towards the student. Do not include next steps in the lesson.
The student can only read markdown-formatted text.
Please start the lesson by identifying what the student got wrong
and proceed with the information necessary for the student to get the next question right.
The lesson should be direct and concise.`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loName: z.string(),
		loDescription: z.string(),
		answerDescriptions: z.string(),
	}),
	responseSchema: z.object({
		score: z.number().min(0).max(100),
		knowledgeGap: z.string(),
		lesson: z.string(),
	}),
});

const parseLesson = llmParse({
	name: "generate-lesson",
	config: DEFAULT_LLM_CONFIG,
	template: `
You're teaching a student preparing for an exam on {{titleName}}. They are studying a chapter titled "{{chapterName}}". Your student aims to master the learning objective "{{loName}}", which is defined as "{{loDescription}}".
{{scoreMessage}}
Please create a comprehensive lesson that addresses the student's knowledge gaps and helps them master the learning objective. The lesson should be directed towards the student and begin with a section outlining their knowledge gap. Avoid including next steps in the lesson. Format the lesson in markdown.
`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loName: z.string(),
		loDescription: z.string(),
		scoreMessage: z.string(),
	}),
	responseSchema: z.object({
		knowledgeGap: z.string(),
		lesson: z.string(),
	}),
});

const parseQuestions = llmParse({
	name: "generate-questions",
	config: DEFAULT_LLM_CONFIG,
	template: `
You're teaching a student who is trying to pass an exam on {{titleName}}.
They are studying a chapter called "{{chapterName}}".
Your student is trying to learn the learning objective "{{loName}}".
which is defined as "{{loDescription}}".
The lesson generated for them is:
{{lesson}}
Please create enough multiple choice questions for this student to test their knowledge of the learning objective.
The multiple choice questions should have 3-5 options where only one is correct.
The multiple choice questions should be challenging to an expert in the subject.
Incorrect options should be similar to the correct option except for a small detail that makes it clearly incorrect.
Here are some similar questions that you can use as a model for the questions you generate. Do not reuse these questions exactly.
{{exampleQuestions}}
`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loName: z.string(),
		loDescription: z.string(),
		lesson: z.string(),
		exampleQuestions: z.string(),
	}),
	responseSchema: z.object({
		multipleChoiceQuestions: z.array(
			z.object({
				text: z.string(),
				options: z.array(z.string()).length(4),
				correctOption: z.number().min(0).max(3),
			}),
		),
	}),
});

const parseShortAnswerFeedback = llmParse({
	name: "short-answer-feedback",
	config: DEFAULT_LLM_CONFIG,
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
Your student is trying to learn the learning objective "{{loName}}".
which is defined as "{{loDescription}}".
They were asked the question "{{questionText}}"
They answered "{{answerText}}"
Please grade their answer using a score between 1 and 100, give them feedback,
and give them some next steps to improve their understanding of the learning objective.
It is important that the next steps are distinct and actionable. Giving only one next step is acceptable.
Assume the student has read the chapter and knows the content.
`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loName: z.string(),
		loDescription: z.string(),
		questionText: z.string(),
		answerText: z.string(),
	}),
	responseSchema: z.object({
		score: z.number().min(0).max(100),
		feedback: z.string(),
	}),
});

const parseMultipleChoiceFeedback = llmParse({
	name: "multiple-choice-feedback",
	config: DEFAULT_LLM_CONFIG,
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
Your student is trying to learn the learning objective "{{loName}}".
which is defined as "{{loDescription}}".
They were asked the question "{{questionText}}"
The options were: {{options}}
They answered "{{answerText}}"
In twenty words or less, explain why their answer is correct or incorrect. Do not address the student or say that the answer is correct or incorrect, just explain why.
`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loName: z.string(),
		loDescription: z.string(),
		questionText: z.string(),
		options: z.string(),
		answerText: z.string(),
	}),
	responseSchema: z.string(),
});

const streamMultipleChoiceFeedback = llmStream({
	name: "multiple-choice-feedback",
	config: DEFAULT_LLM_CONFIG,
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
Your student is trying to learn the learning objective "{{loName}}".
which is defined as "{{loDescription}}".
They were asked the question "{{questionText}}"
The options were: {{options}}
They answered "{{answerText}}"
In twenty words or less, explain why their answer is correct or incorrect. Do not address the student or say that the answer is correct or incorrect, just explain why.
`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loName: z.string(),
		loDescription: z.string(),
		questionText: z.string(),
		options: z.string(),
		answerText: z.string(),
	}),
});

export default {
	parse: {
		evaluation: parseEvaluation,
		lesson: parseLesson,
		questions: parseQuestions,
		multipleChoiceFeedback: parseMultipleChoiceFeedback,
		shortAnswerFeedback: parseShortAnswerFeedback,
	},
	stream: {
		multipleChoiceFeedback: streamMultipleChoiceFeedback,
	},
};
