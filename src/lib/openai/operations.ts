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

const aluFlashcardsConfig = {
	name: "alu-flashcards",
	template: `
You are preparing a student to take an exam on {{titleName}}. You are an expert in this field.
The student has completed an Atomic Learning Unit (ALU) called "{{aluName}}".

The scenario they studied was:
{{scenario}}

Core concepts covered:
{{coreConcepts}}

Key learning points:
{{keyLearningPoints}}

They have completed their study of this ALU and answered all the questions. Now they would like flashcards to reinforce what they learned, with extra focus on areas where they struggled.

Here are the questions they got wrong:
{{wrongAnswerDescription}}

Please create 5-10 flashcards that:
1. Cover the key concepts and learning points from this ALU
2. Give extra attention to the areas where the student struggled
3. Include a brief justification for each flashcard explaining why it was included

Each side of the flashcard and the justification can only have markdown formatted text. Do not make the entirety of the text bold.
The front should be a question similar to what might appear on the exam.
The back should be a clear, concise answer.
`,
	parameters: z.object({
		titleName: z.string(),
		aluName: z.string(),
		scenario: z.string(),
		coreConcepts: z.string(),
		keyLearningPoints: z.string(),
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

// ALU System Operations

const zonesConfig = {
	name: "generate-zones",
	template: `
You're structuring content for a certification exam preparation course on {{titleName}}.
Break the certification content into Zones (major topic areas).
Each Zone will contain multiple Atomic Learning Units (ALUs).

Create 4-8 zones that comprehensively cover the certification material.
Each zone should:
- Focus on a distinct area of the certification
- Be broad enough to contain 3-8 ALUs
- Have minimal overlap with other zones
- Have a clear name and description

For each zone, also define the ALUs it will contain. Each ALU needs:
- A descriptive name
- 3-5 core concepts that the ALU will cover

The zones and ALUs should be ordered in a logical learning progression.
`,
	parameters: z.object({
		titleName: z.string(),
	}),
	responseSchema: z.object({
		zones: z.array(
			z.object({
				name: z.string(),
				description: z.string(),
				alus: z
					.array(
						z.object({
							name: z.string(),
							coreConcepts: z.array(z.string()).min(3).max(5),
						}),
					)
					.min(3)
					.max(8),
			}),
		),
	}),
};

const aluScenarioConfig = {
	name: "generate-alu-scenario",
	template: `
You're creating content for a certification exam preparation course on {{titleName}}.
Zone: {{zoneName}} - {{zoneDescription}}
ALU: {{aluName}}

The ALU should cover these core concepts:
{{coreConcepts}}

Create a rich case study scenario that:
1. Is realistic and engaging - like a real-world situation a professional might encounter
2. Sets up a context that can be questioned from multiple angles
3. Contains enough detail for 5 distinct questions
4. Maps to 3-4 specific learning objectives
5. Thoroughly covers all of the core concepts listed above

The scenario should be 300-500 words and read like a real-world situation.
It should include:
- A specific context or situation
- Key details that will be tested in the questions
- Enough complexity to explore multiple concepts

Structure the scenario as an array of nodes where each node is either:
1. A text node containing markdown content
2. An image node with a detailed description of a diagram that would help illustrate the concept

For image nodes, provide clear, detailed descriptions suitable for image generation. The description should specify:
- What the diagram should show (architecture diagram, flowchart, concept map, etc.)
- Key elements and their relationships
- Any labels or text that should appear in the image

Include 1-2 image nodes where visual diagrams would enhance understanding of the scenario.
Each text node should be a complete section of content, not split mid-paragraph.

Also provide:

1. 3-5 Key Learning Points - The specific knowledge students should gain from this ALU.
   These should be actionable insights or important facts that could appear on the exam.
   They should be derived from the core concepts.
   Examples: "VPC peering connections are not transitive", "IAM roles can be assumed cross-account"

2. 3-4 Learning Objectives that this scenario teaches.
   Each learning objective should have:
   - A clear name (e.g., "Configure VPC Peering")
   - A description explaining what the student will learn
   - 2-4 Success Criteria - specific, measurable statements of what a student must demonstrate to show mastery

   Success criteria should:
   - Start with an action verb (identify, explain, configure, troubleshoot, etc.)
   - Be specific enough to create exam questions from
   - Be observable/measurable

   Example success criteria:
   - "Identify the correct IAM policy statements needed for cross-account access"
   - "Explain why VPC peering connections are not transitive"
   - "Select the appropriate S3 storage class based on access patterns"
`,
	parameters: z.object({
		titleName: z.string(),
		zoneName: z.string(),
		zoneDescription: z.string(),
		aluName: z.string(),
		coreConcepts: z.string(),
	}),
	responseSchema: z.object({
		scenarioNodes: z.array(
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
		keyLearningPoints: z
			.array(z.string())
			.min(3)
			.max(5)
			.describe("Specific knowledge students should gain from this ALU"),
		learningObjectives: z
			.array(
				z.object({
					name: z.string(),
					description: z.string(),
					successCriteria: z
						.array(z.string())
						.min(2)
						.max(4)
						.describe(
							"Specific, measurable criteria that demonstrate mastery of this LO",
						),
				}),
			)
			.min(3)
			.max(4),
	}),
};

const aluQuestionsConfig = {
	name: "generate-alu-questions",
	template: `
You're creating questions for a certification exam preparation course.
Title: {{titleName}}
Zone: {{zoneName}}
ALU: {{aluName}}

Scenario:
{{scenario}}

Core Concepts Being Tested:
{{coreConcepts}}

Key Learning Points Students Should Know:
{{keyLearningPoints}}

Learning Objectives with Success Criteria:
{{losFormatted}}

Create exactly 5 multiple-choice questions about this scenario.
Each question should:
1. Reference the scenario explicitly
2. Test one or more learning objectives by verifying their success criteria
3. Test knowledge of the core concepts and key learning points
4. Have 4 options with one correct answer
5. Be challenging to someone who hasn't mastered the material
6. Include a hint that guides students toward the answer without giving it away

CRITICAL: Each question MUST directly test at least one success criterion from the learning objectives.
The success criteria tell you exactly what students need to demonstrate - use them to craft precise questions.

For each question, specify which learning objectives it tests and with what weight.
The weight indicates how much this question tests that specific LO (0.0 to 1.0).
A question can test multiple LOs with different weights.
The total weights per question should sum to approximately 1.0.

The correct option should be indicated with a zero-based index (0-3).
The correct option should not always be in the same position.
Incorrect options should be plausible but clearly wrong to someone who has mastered the material.

HINTS: Each question must have a hint that:
- Uses the Socratic method to guide thinking without revealing the answer
- Points to relevant concepts or asks a clarifying question
- Helps students who have partial knowledge reach the correct answer
- Is 1-2 sentences maximum
Example hints:
- "Consider what happens when network traffic needs to cross VPC boundaries."
- "Think about which service is responsible for DNS resolution in this architecture."
- "What are the implications of the 'least privilege' principle here?"

IMPORTANT: Use the core concepts and key learning points to ensure questions test the most important knowledge.
Questions should verify that students understand the specific insights in the key learning points.
`,
	parameters: z.object({
		titleName: z.string(),
		zoneName: z.string(),
		aluName: z.string(),
		scenario: z.string(),
		coreConcepts: z.string(),
		keyLearningPoints: z.string(),
		losFormatted: z.string(),
	}),
	responseSchema: z.object({
		questions: z.array(
			z.object({
				num: z.number().min(1).max(5),
				text: z.string(),
				options: z.array(z.string()).length(4),
				correctOption: z.number().min(0).max(3),
				hint: z
					.string()
					.describe(
						"Socratic hint to guide students without giving away the answer",
					),
				loWeights: z.array(
					z.object({
						loNum: z.number(),
						weight: z.number().min(0).max(1),
					}),
				),
			}),
		),
	}),
};

const aluFeedbackConfig = {
	name: "alu-question-feedback",
	template: `
A student is preparing for a certification test on {{titleName}}.
They are working through a scenario-based learning unit.

The scenario is:
{{scenario}}

They were asked: "{{questionText}}"
The options were:
{{options}}

They answered: "{{answerText}}"
The correct answer was: "{{correctAnswer}}"

In twenty words or less, use the Socratic method to help them understand why their answer is incorrect. Ask a guiding question that leads them to discover why the correct answer is better. Reference the scenario when relevant.
`,
	parameters: z.object({
		titleName: z.string(),
		scenario: z.string(),
		questionText: z.string(),
		options: z.string(),
		answerText: z.string(),
		correctAnswer: z.string(),
	}),
	responseSchema: z.string(),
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
		aluFlashcards: llmParse(aluFlashcardsConfig),
		defaultContent: llmParse(defaultContentConfig),
		chapter0Content: llmParse(chapter0ContentConfig),
		// ALU System Operations
		zones: llmParse(zonesConfig),
		aluScenario: llmParse(aluScenarioConfig),
		aluQuestions: llmParse(aluQuestionsConfig),
		aluFeedback: llmParse(aluFeedbackConfig),
	},
	stream: {
		multipleChoiceFeedback: llmStream(multipleChoiceFeedbackConfig),
		aluFeedback: llmStream(aluFeedbackConfig),
	},
};
