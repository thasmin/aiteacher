import * as z from "zod/v4";
import { llmParse, llmStream } from "./llm";

// Configuration objects for LLM operations
const lessonConfig = {
	name: "generate-lesson",
	template: `
You're teaching a student preparing for an exam on {{titleName}}. They are studying a chapter titled "{{chapterName}}". Your student aims to master the learning objective "{{loName}}", which is defined as "{{loDescription}}".
{{scoreMessage}}
Please create a comprehensive lesson that addresses the student's knowledge gaps and helps them master the learning objective.
The lesson should be directed towards the student and begin with a section outlining their knowledge gap.
Avoid including next steps in the lesson.
Format the lesson in markdown. It must have proper headings and subheadings.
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
The correct option should be indicated with a number that is a zero-based index.
The correct option should not always be in the same position.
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

const multipleChoiceFeedbackConfig = {
	name: "multiple-choice-feedback",
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
{{loDetails}}
They were asked the question "{{questionText}}"
The options were: {{options}}
They answered "{{answerText}}"
In twenty words or less, explain why their answer is correct or incorrect. Do not address the student or say that the answer is correct or incorrect, just explain why.
`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loDetails: z.string(),
		questionText: z.string(),
		options: z.string(),
		answerText: z.string(),
	}),
	responseSchema: z.string(),
};

const losConfig = {
	name: "generate-los",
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
	template: `
You're writing a book to help students pass the {{titleName}} exam.
Do not include chapters about why or how to take the exam.
Structure the book into chapters, each with a title, and a brief description. Do not refer to the chapter in the description.
Aim to minimize the number of chapters while ensuring that learning the content in each chapter enables students to pass the exam.
For each chapter, create 1 to 5 unique learning objectives that comprehensively cover the chapter's material. Each learning objective should have a name and a brief description. Aim to minimize the number of objectives while ensuring all content is addressed, and feel free to combine related objectives where appropriate.
When the student has learned all of the learning objectives, they should be able to pass the exam.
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
	template: `
A student is preparing for a certification test on {{titleName}}.
They are studying a chapter titled {{chapterName}}.
{{loDetails}}
They were asked some questions to test their knowledge of the learning objective.
{{answerDescriptions}}
Create a one or two sentence summary of their knowledge gap based on the questions they got wrong.
This knowledge gap summary should be directed towards the student and identify specific areas they need to focus on.
If they got all questions correct, acknowledge their understanding.`,
	parameters: z.object({
		titleName: z.string(),
		chapterName: z.string(),
		loDetails: z.string(),
		answerDescriptions: z.string(),
	}),
	responseSchema: z.object({
		knowledgeGap: z.string(),
	}),
};

const chapterReviewContentConfig = {
	name: "chapter-review-content",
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
Format the lesson in markdown. It must have proper headings and subheadings.
The lesson should be practical and focused on helping them master the areas where they struggled.

Then, create 8-10 multiple choice questions that specifically test the knowledge gaps identified above.
The questions should be different than the ones they answered incorrectly before.
The questions should be challenging and cover all the areas where the student struggled.
Each question should have 4 options where only one is correct.
The correct option should be indicated with a number that is a zero-based index.
The correct option should not always be in the same position.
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
				options: z.array(z.string()),
				correctOption: z.number().min(0),
			}),
		),
	}),
};

const chapter0ContentConfig = {
	name: "generate-chapter-0-content",
	template: `
You are creating an onboarding lesson for Knowledge Gap Guide, an AI-powered learning platform.
The lesson is for the certification: {{titleName}}.

Create a welcoming lesson that:
1. Explains how Knowledge Gap Guide works:
   - Students read AI-generated lessons tailored to their needs
   - They answer multiple-choice questions to test understanding
   - They receive instant AI-powered feedback on each answer
   - After completing a chapter, they get flashcards to review key concepts
   - The platform identifies knowledge gaps and helps students focus on what they need to learn

2. Introduces a simple foundational concept from {{titleName}} as a hands-on example
   - This should be something very basic that new learners would need to know
   - Keep it brief - just enough to demonstrate the learning flow

3. Encourages the student to try the questions below to experience the platform

The lesson should be friendly, encouraging, and give users confidence to proceed.
Format in markdown with proper headings.
Keep it concise (300-400 words).

Then create exactly 3 multiple-choice questions:
- Question 1: About how the platform works (e.g., what happens after answering questions)
- Question 2: About how the platform works (e.g., what students get after completing a chapter)
- Question 3: About the foundational concept from the certification (the sample content)

Each question should have 4 options where only one is correct.
The correct option should be indicated with a zero-based index.
`,
	parameters: z.object({
		titleName: z.string(),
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

const defaultContentConfig = {
	name: "generate-default-content",
	template: `
You're preparing a student to take an exam on {{titleName}}. You are an expert in this field.
They are studying a chapter titled "{{chapterName}}".
Your student aims to master the learning objective "{{loName}}", which is defined as "{{loDescription}}".

First, create a comprehensive lesson that helps students master this learning objective.
The lesson should be directed towards the student and cover all key concepts needed.
The lesson should be self-contained and not assume prior personalized assessment.

Your lesson should be structured as an array of nodes where each node is either:
1. A text node containing markdown content with proper headings and subheadings
2. An image node with a detailed description of a diagram that would help illustrate the concept and alt text for the image

For image nodes, provide clear, detailed descriptions suitable for image generation. The description should specify:
- What the diagram should show
- The style (e.g., flowchart, diagram, illustration, concept map)
- Key elements and their relationships
- Any labels or text that should appear in the image

Intersperse image nodes throughout the lesson where visual diagrams would enhance understanding.
Each text node should be a complete section of content, not split mid-paragraph.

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
		nodes: z.array(
			z.union([
				z.object({
					type: z.literal("text"),
					content: z.string(),
				}),
				z.object({
					type: z.literal("image"),
					description: z.string(),
					altText: z.string(),
				}),
			]),
		),
		multipleChoiceQuestions: z.array(
			z.object({
				text: z.string(),
				options: z.array(z.string()).length(4),
				correctOption: z.number().min(0).max(3),
			}),
		),
	}),
};

const userEventSummaryConfig = {
	name: "user-event-summary",
	template: `
You are analyzing a user's activity on Knowledge Gap Guide, an AI-powered learning platform for certification exam preparation.

Platform context:
- Users get one introductory chapter (Chapter 0: "Getting Started") and one chapter with 3 free lessons
- After completing free content, users see a paywall offering subscription or one-time purchase
- The purchase funnel is: Register → Start free chapter → Complete lessons → See paywall → Subscribe/Purchase

User information:
- Name: {{userName}}
- Email: {{userEmail}}
- Registered: {{registrationDate}}

Activity metrics:
- Total events: {{totalEvents}}
- Lessons started: {{lessonsStarted}}
- Lessons completed: {{lessonsCompleted}}
- Chapters completed: {{chaptersCompleted}}
- Titles started: {{titlesStarted}}
- Titles completed: {{titlesCompleted}}
- Paywall views: {{paywallViews}}
- Subscribe button clicks: {{subscribeClicks}}
- Purchase button clicks: {{purchaseClicks}}

Recent activity timeline (most recent first):
{{eventTimeline}}

Please provide a 2 sentence summary of this user's journey that includes:
1. How far they got in the free-to-paid conversion funnel
2. Their engagement level (active learner vs. just browsing)
3. Any notable patterns or drop-off points
`,
	parameters: z.object({
		userName: z.string(),
		userEmail: z.string(),
		registrationDate: z.string(),
		totalEvents: z.string(),
		lessonsStarted: z.string(),
		lessonsCompleted: z.string(),
		chaptersCompleted: z.string(),
		titlesStarted: z.string(),
		titlesCompleted: z.string(),
		paywallViews: z.string(),
		subscribeClicks: z.string(),
		purchaseClicks: z.string(),
		eventTimeline: z.string(),
	}),
	responseSchema: z.object({
		summary: z.string(),
		funnelStage: z.enum([
			"registered_only",
			"started_learning",
			"completed_free_content",
			"saw_paywall",
			"clicked_purchase",
			"converted",
		]),
		engagementLevel: z.enum(["low", "medium", "high"]),
	}),
};

export default {
	parse: {
		knowledgeGapFromAnswers: llmParse(knowledgeGapFromAnswersConfig),
		chapterReviewContent: llmParse(chapterReviewContentConfig),
		lesson: llmParse(lessonConfig),
		questions: llmParse(questionsConfig),
		multipleChoiceFeedback: llmParse(multipleChoiceFeedbackConfig),
		los: llmParse(losConfig),
		title: llmParse(titleConfig),
		personalizedFlashcards: llmParse(personalizedFlashcardsConfig),
		generalFlashcards: llmParse(generalFlashcardsConfig),
		defaultContent: llmParse(defaultContentConfig),
		chapter0Content: llmParse(chapter0ContentConfig),
		userEventSummary: llmParse(userEventSummaryConfig),
	},
	stream: {
		multipleChoiceFeedback: llmStream(multipleChoiceFeedbackConfig),
	},
};
