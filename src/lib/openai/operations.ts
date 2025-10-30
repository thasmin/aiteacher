import * as z from "zod/v4";
import { DEFAULT_LLM_CONFIG, llmParse, llmStream } from "./llm";

// Configuration objects for LLM operations
const lessonConfig = {
	name: "generate-lesson",
	config: DEFAULT_LLM_CONFIG,
	template: `
You're teaching a student preparing for an exam on {{titleName}}. They are studying a chapter titled "{{chapterName}}". Your student aims to master the learning objective "{{loName}}", which is defined as "{{loDescription}}".
{{scoreMessage}}
Please create a comprehensive lesson that addresses the student's knowledge gaps and helps them master the learning objective.
The lesson should be directed towards the student and begin with a section outlining their knowledge gap.
Avoid including next steps in the lesson.
Format the lesson in markdown. Please use proper headings and subheadings.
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
};

const questionsConfig = {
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
Please avoid creating more than 10 multiple choice questions and avoid creating questions that test the exact same knowledge as another question.
The multiple choice questions should have 3-5 options where only one is correct.
The multiple choice questions should be challenging to an expert in the subject.
The options might be randomized and should not have a letter in front of them.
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
};

const shortAnswerFeedbackConfig = {
	name: "short-answer-feedback",
	config: DEFAULT_LLM_CONFIG,
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
Your student is trying to learn the learning objective "{{loName}}".
which is defined as "{{loDescription}}".
They were asked the question "{{questionText}}"
They answered "{{answerText}}"
Please grade their answer using an integer score between 1 and 100, give them feedback,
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
};

const multipleChoiceFeedbackConfig = {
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
};

const chapterAssessmentConfig = {
	name: "chapter-assessment",
	config: DEFAULT_LLM_CONFIG,
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
To assess their understanding of this chapter, they are presented with the question: "{{question}}".
Their response is: {{answer}}.
In this chapter, there are specific learning objectives that the student should work on.
{{loDescriptions}}
Please provide an integer score between 60 and 100 that reflects how well the student answered the question.
Then please provide a one or two sentence summary of the student's strengths and knowledge gap based on their answer.
This knowledge gap summary should be directed towards the student.
For each learning objective:
1. Evaluate the student's knowledge with an integer on a scale from 60 to 100, reflecting the student's understanding based on their answer. Once the student masters all learning objectives, they should be able to answer all final exam questions related to this chapter accurately.
2. Indicate whether the student already has a firm grasp of this learning objective and further studying will be ineffective compared to studying other learning objectives for this test.
`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		question: z.string(),
		answer: z.string(),
		loDescriptions: z.string(),
	}),
	responseSchema: z.object({
		score: z.number().min(0).max(100),
		knowledgeGap: z.string(),
		learningObjectives: z.array(
			z.object({
				name: z.string(),
				score: z.number().min(0).max(100),
				knowledgeGap: z.string(),
				shouldNotStudy: z.boolean(),
			}),
		),
	}),
};

const losConfig = {
	name: "generate-los",
	config: DEFAULT_LLM_CONFIG,
	template: `
You are preparing a student to take an exam on {{titleName}}. You are an expert in this field.
The content has been divided into chapters to help the student focus on one subject at a time.
The list of chapters is: {{chapterList}}.
Think about the chapter called {{chapterName}} and what the student needs to know to pass the exam.
Please generate a list of three to five learning objectives for this chapter. Try to minimize the number of learning objectives.
The learning objectives should be specific to this chapter and should not include information that primarily belongs in another chapter.
Each learning objective should have a name and a description.
When the student has mastered the learning objectives, they should be able to correctly answer the exam questions that are related to this chapter.
There are many other chapters in this title, so these learning objectives should be specific to this chapter.
`,
	parameters: z.object({
		titleName: z.string(),
		chapterList: z.string(),
		chapterName: z.string(),
	}),
	responseSchema: z.object({
		learningObjectives: z.array(
			z.object({
				name: z.string(),
				description: z.string(),
			}),
		),
	}),
};

const titleConfig = {
	name: "generate-title",
	config: DEFAULT_LLM_CONFIG,
	template: `
You're writing a book to help students pass the {{titleName}} exam. Do not include chapters about why or how to take the exam. Structure the book into chapters, each with a title, a brief description, and a pre-chapter question to assess prior knowledge. Do not refer to the chapter in the description. Aim to minimize the number of chapters while ensuring that learning the content in each chapter enables students to pass the exam.
For each chapter, create 1 to 5 unique learning objectives that comprehensively cover the chapter's material. Each learning objective should have a name and a brief description. Aim to minimize the number of objectives while ensuring all content is addressed, and feel free to combine related objectives where appropriate.
When the student has learned all of the learning objectives, they should be able to pass the exam.
Additionally, describe what potential gaps would remain in the student's knowledge after learning all of the learning objectives.
`,
	parameters: z.object({
		titleName: z.string(),
	}),
	responseSchema: z.object({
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
};

const personalizedFlashcardsConfig = {
	name: "personalized-flashcards",
	config: DEFAULT_LLM_CONFIG,
	template: `
You are preparing a student to take an exam on {{titleName}}. You are an expert in this field.
We are focusing on the chapter called {{chapterName}} which is described as {{chapterDescription}}.
They have already completed their study of this chapter to their satisfaction, but they would like to review the material to make sure they have not forgotten anything.
There already are flashcards for all of the material in the chapter, but we would like to add some flashcards to reinforce the concepts that the student had trouble learning.
For each flashcard, please add a brief justification about why this flashcard was included. This justification should be directed at the student.
Each side of the flashcard and the justification can only have markdown formatted text. Do not make the entirety of the text bold.
Here are the questions they had trouble with:
{{wrongAnswerDescription}}
`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		chapterDescription: z.string(),
		wrongAnswerDescription: z.string(),
	}),
	responseSchema: z.object({
		flashcards: z.array(
			z.object({
				front: z.string(),
				back: z.string(),
				justification: z.string(),
			}),
		),
	}),
};

const generalFlashcardsConfig = {
	name: "general-flashcards",
	config: DEFAULT_LLM_CONFIG,
	template: `
You are preparing a student to take an exam on {{titleName}}. You are an expert in this field.
The content has been divided into chapters to help the student focus on one subject at a time. The chapters are: {{chapterList}}.
We are focusing on the chapter called {{chapterName}} which is described as {{chapterDescription}}.
They have already completed their study of this chapter to their satisfaction, but they would like to review the material to make sure they have not forgotten anything.
Please create some flashcards that will ensure that they remember this material when they take the exam. The front of the flashcards should be similar to questions that are on the exam and the back should be the correct answer to that question. These flashcards should be comprehensive and cover everything on the exam that is related to this chapter.
Each side of the flashcard can only have markdown formatted text. Do not make all of the text bold.
`,
	parameters: z.object({
		titleName: z.string(),
		chapterList: z.string(),
		chapterName: z.string(),
		chapterDescription: z.string(),
	}),
	responseSchema: z.object({
		flashcards: z.array(
			z.object({
				front: z.string(),
				back: z.string(),
			}),
		),
	}),
};

// Score calculation removed - replaced with knowledge gap tracking

const knowledgeGapFromAnswersConfig = {
	name: "knowledge-gap-from-answers",
	config: DEFAULT_LLM_CONFIG,
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
Your student is trying to learn the learning objective "{{loName}}"
which is defined as "{{loDescription}}".
They were asked some questions to test their knowledge of the learning objective.
{{answerDescriptions}}
Create a one or two sentence summary of their knowledge gap based on the questions they got wrong.
This knowledge gap summary should be directed towards the student and identify specific areas they need to focus on.
If they got all questions correct, acknowledge their understanding.`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loName: z.string(),
		loDescription: z.string(),
		answerDescriptions: z.string(),
	}),
	responseSchema: z.object({
		knowledgeGap: z.string(),
	}),
};

const chapterReviewContentConfig = {
	name: "chapter-review-content",
	config: DEFAULT_LLM_CONFIG,
	template: `
A student is preparing for a certification test on {{titleName}}.
They have completed all learning objectives in the chapter titled "{{chapterName}}".
However, they made some mistakes and need a custom review lesson.

Here are the learning objectives they studied and their knowledge gaps:
{{loKnowledgeGaps}}

And here are specific incorrect answers that need addressing:
{{incorrectAnswers}}

Create a comprehensive review lesson that addresses all of these knowledge gaps.
The lesson should be directed towards the student and begin with an overall summary of what they need to review.
Format the lesson in markdown with proper headings and subheadings.
The lesson should be practical and focused on helping them master the areas where they struggled.

Then, create 8-10 multiple choice questions that specifically test the knowledge gaps identified above.
The questions should be challenging and cover all the areas where the student struggled.
Each question should have 4 options where only one is correct.
Incorrect options should be plausible but clearly wrong to someone who has mastered the material.`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loKnowledgeGaps: z.string(),
		incorrectAnswers: z.string(),
	}),
	responseSchema: z.object({
		overallGap: z.string(),
		lesson: z.string(),
		multipleChoiceQuestions: z.array(
			z.object({
				text: z.string(),
				options: z.array(z.string()).length(4),
				correctOption: z.number().min(0).max(3),
			}),
		),
	}),
};

const personalizedLessonConfig = {
	name: "personalized-lesson",
	config: DEFAULT_LLM_CONFIG,
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
Your student is trying to learn the learning objective "{{loName}}"
which is defined as "{{loDescription}}".
They were asked some questions to test their knowledge of the learning objective.
{{answerDescriptions}}
Create a one or two sentence summary of their knowledge gap based on the questions they got wrong.
This knowledge gap summary should be directed towards the student.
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
		knowledgeGap: z.string(),
		lesson: z.string(),
	}),
};

const defaultContentConfig = {
	name: "generate-default-content",
	config: DEFAULT_LLM_CONFIG,
	template: `
You're preparing a student to take an exam on {{titleName}}. You are an expert in this field.
They are studying a chapter titled "{{chapterName}}".
Your student aims to master the learning objective "{{loName}}", which is defined as "{{loDescription}}".

First, create a comprehensive lesson that helps students master this learning objective.
The lesson should be directed towards the student and cover all key concepts needed.
Format the lesson in markdown. Please use proper headings and subheadings.
The lesson should be self-contained and not assume prior personalized assessment.

Then, create multiple choice questions to test the student's knowledge of the learning objective.
Please create 6-9 multiple choice questions that comprehensively test this learning objective.
The questions should be challenging to an expert in the subject.
The multiple choice questions should have 4 options where only one is correct.
The options should not have letters in front of them.
Incorrect options should be similar to the correct option except for a small detail that makes it clearly incorrect.
`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loName: z.string(),
		loDescription: z.string(),
	}),
	responseSchema: z.object({
		lesson: z.string(),
		multipleChoiceQuestions: z.array(
			z.object({
				text: z.string(),
				options: z.array(z.string()).length(4),
				correctOption: z.number().min(0).max(3),
			}),
		),
	}),
};

export default {
	parse: {
		knowledgeGapFromAnswers: llmParse(knowledgeGapFromAnswersConfig),
		chapterReviewContent: llmParse(chapterReviewContentConfig),
		personalizedLesson: llmParse(personalizedLessonConfig),
		lesson: llmParse(lessonConfig),
		questions: llmParse(questionsConfig),
		shortAnswerFeedback: llmParse(shortAnswerFeedbackConfig),
		multipleChoiceFeedback: llmParse(multipleChoiceFeedbackConfig),
		chapterAssessment: llmParse(chapterAssessmentConfig),
		los: llmParse(losConfig),
		title: llmParse(titleConfig),
		personalizedFlashcards: llmParse(personalizedFlashcardsConfig),
		generalFlashcards: llmParse(generalFlashcardsConfig),
		defaultContent: llmParse(defaultContentConfig),
	},
	stream: {
		chapterAssessment: llmStream(chapterAssessmentConfig),
		multipleChoiceFeedback: llmStream(multipleChoiceFeedbackConfig),
	},
};
