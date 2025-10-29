import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import calculateScore from "../../../../src/lib/openai/calculateScore";
import generatePersonalizedLesson from "../../../../src/lib/openai/generatePersonalizedLesson";
import {
	createTestAnswer,
	createTestChapter,
	createTestEvaluation,
	createTestLearningObjective,
	createTestQuestion,
	createTestTitle,
	createTestUser,
} from "../../../db/helpers";
import { setupTestDatabase } from "../../../db/setup-test-db";
import { testDb } from "../../../db/test-db";

describe("Historical Preservation vs New Content Generation", () => {
	beforeAll(async () => {
		await setupTestDatabase();
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("should preserve exact content student studied in completed evaluation", async () => {
		// Mock AI responses
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);

		// First call: calculateScore returns just the score
		mockOpenAI.mockResolvedValueOnce({
			output_parsed: {
				score: 85,
			},
		} as any);

		// Second call: generatePersonalizedLesson returns lesson and knowledgeGap
		mockOpenAI.mockResolvedValueOnce({
			output_parsed: {
				lesson:
					"COMPLETELY DIFFERENT lesson content that should go to new evaluation",
				knowledgeGap:
					"COMPLETELY DIFFERENT knowledge gap that should go to new evaluation",
			},
		} as any);

		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create evaluation with specific content that student actually studied
		const originalEvaluation = await createTestEvaluation(user.id, lo.id, {
			lesson: "ORIGINAL lesson that student actually read and studied from",
			knowledgeGap:
				"ORIGINAL knowledge gap that motivated the student to study",
		});

		const question = await createTestQuestion(originalEvaluation.id, {
			type: "multiple_choice",
			text: "What concept did you learn from the ORIGINAL lesson?",
			options: ["Concept A", "Concept B", "Concept C", "Concept D"],
			correctOption: 1,
		});

		await createTestAnswer(question.id, user.id, {
			selectedOption: 0, // Wrong answer
			isCorrect: false,
		});

		// Execute completion in two phases (mimicking worker behavior)
		await calculateScore({ userId: user.id }, originalEvaluation.id);
		await generatePersonalizedLesson({ userId: user.id }, originalEvaluation.id);

		// Get all evaluations for this learning objective
		const allEvaluations = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("loId", "=", lo.id)
			.where("userId", "=", user.id)
			.orderBy("createdAt")
			.execute();

		expect(allEvaluations).toHaveLength(2);

		// HISTORICAL EVALUATION: Must preserve exactly what student studied
		const historicalEval = allEvaluations.find(
			(e) => e.id === originalEvaluation.id,
		);
		expect(historicalEval).toBeDefined();
		if (!historicalEval) return;
		expect(historicalEval.gradedAt).not.toBeNull();
		expect(historicalEval.score).toBe(85);
		expect(historicalEval.lesson).toBe(
			"ORIGINAL lesson that student actually read and studied from",
		);
		expect(historicalEval.knowledgeGap).toBe(
			"ORIGINAL knowledge gap that motivated the student to study",
		);

		// NEW EVALUATION: Should have AI-generated updated content for future study
		const newEval = allEvaluations.find((e) => e.id !== originalEvaluation.id);
		expect(newEval).toBeDefined();
		if (!newEval) return;
		expect(newEval.gradedAt).toBeNull(); // Draft for future study
		expect(newEval.score).toBeNull();
		expect(newEval.lesson).toBe(
			"COMPLETELY DIFFERENT lesson content that should go to new evaluation",
		);
		expect(newEval.knowledgeGap).toBe(
			"COMPLETELY DIFFERENT knowledge gap that should go to new evaluation",
		);
	});

	it("should allow reconstruction of student's learning journey", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Simulate 3 study sessions with different content each time
		const studySessions = [
			{
				studiedLesson: "Session 1: Basic concepts introduction",
				studiedGap: "Session 1: Student needs to learn fundamentals",
				questionText: "Basic question about fundamentals",
				correctAnswer: false,
				expectedScore: 60,
				aiGeneratedLesson: "Session 1 UPDATED: Remedial basic concepts",
				aiGeneratedGap: "Session 1 UPDATED: Focus on foundational skills",
			},
			{
				studiedLesson: "Session 1 UPDATED: Remedial basic concepts",
				studiedGap: "Session 1 UPDATED: Focus on foundational skills",
				questionText: "Intermediate question with real examples",
				correctAnswer: true,
				expectedScore: 80,
				aiGeneratedLesson: "Session 2 UPDATED: Advanced concepts introduction",
				aiGeneratedGap: "Session 2 UPDATED: Ready for complex scenarios",
			},
			{
				studiedLesson: "Session 2 UPDATED: Advanced concepts introduction",
				studiedGap: "Session 2 UPDATED: Ready for complex scenarios",
				questionText: "Complex problem requiring deep understanding",
				correctAnswer: true,
				expectedScore: 95,
				aiGeneratedLesson: "Session 3 UPDATED: Mastery level content",
				aiGeneratedGap: "Session 3 UPDATED: Minimal gaps remaining",
			},
		];

		const evaluation = await createTestEvaluation(user.id, lo.id, {
			lesson: studySessions[0].studiedLesson,
			knowledgeGap: studySessions[0].studiedGap,
		});
		const completedEvaluations = [evaluation.id];

		for (const [index, session] of studySessions.entries()) {
			const evalId = completedEvaluations[index];
			const question = await createTestQuestion(evalId, {
				type: "multiple_choice",
				text: session.questionText,
				options: ["Wrong", "Correct", "Also wrong", "Still wrong"],
				correctOption: 1,
			});

			await createTestAnswer(question.id, user.id, {
				selectedOption: session.correctAnswer ? 1 : 0,
				isCorrect: session.correctAnswer,
			});

			// Mock AI responses for this session
			const { openai } = await import("../../../../src/lib/openai/common");
			const mockOpenAI = vi.mocked(openai.responses.parse);

			// First call: calculateScore returns just the score
			mockOpenAI.mockResolvedValueOnce({
				output_parsed: {
					score: session.expectedScore,
				},
			} as any);

			// Second call: generatePersonalizedLesson returns lesson and knowledgeGap
			mockOpenAI.mockResolvedValueOnce({
				output_parsed: {
					lesson: session.aiGeneratedLesson,
					knowledgeGap: session.aiGeneratedGap,
				},
			} as any);

			await calculateScore({ userId: user.id }, evalId);
			const newEvalId = await generatePersonalizedLesson({ userId: user.id }, evalId);
			if (newEvalId) completedEvaluations.push(newEvalId);
		}

		// Verify complete learning journey is preserved
		const allEvaluations = await testDb
			.selectFrom("evaluations")
			.selectAll()
			.where("loId", "=", lo.id)
			.where("userId", "=", user.id)
			.orderBy("createdAt")
			.execute();

		// Should have 3 completed + 1 new draft = 4 total
		expect(allEvaluations).toHaveLength(4);

		// Verify each historical evaluation preserves what student actually studied
		for (const [index, session] of studySessions.entries()) {
			const historicalEval = allEvaluations.find(
				(e) => e.id === completedEvaluations[index],
			);

			expect(historicalEval).toBeDefined();
			if (!historicalEval) continue;
			expect(historicalEval.gradedAt).not.toBeNull();
			expect(historicalEval.score).toBe(session.expectedScore);
			expect(historicalEval.lesson).toBe(session.studiedLesson); // Preserved exactly
			expect(historicalEval.knowledgeGap).toBe(session.studiedGap); // Preserved exactly
		}

		// Verify the new draft has the latest AI-generated content
		const newDraft = allEvaluations.find((e) => e.gradedAt === null);
		expect(newDraft).toBeDefined();
		if (!newDraft) return;
		expect(newDraft.lesson).toBe("Session 3 UPDATED: Mastery level content");
		expect(newDraft.knowledgeGap).toBe(
			"Session 3 UPDATED: Minimal gaps remaining",
		);
	});

	it("should enable accurate progress tracking based on historical data", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create evaluation with original content
		const evaluation = await createTestEvaluation(user.id, lo.id, {
			lesson: "Trigonometry basics: sin, cos, tan functions",
			knowledgeGap: "Student needs to understand unit circle",
		});

		const question = await createTestQuestion(evaluation.id, {
			type: "short_answer",
			text: "Explain the relationship between sin and cos",
		});

		await createTestAnswer(question.id, user.id, {
			answerText: "Sin and cos are complementary functions",
			score: 75,
			feedback: "Good start, but missing key details about unit circle",
		});

		// Mock AI responses
		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);

		// First call: calculateScore returns just the score
		mockOpenAI.mockResolvedValueOnce({
			output_parsed: {
				score: 75,
			},
		} as any);

		// Second call: generatePersonalizedLesson returns lesson and knowledgeGap
		mockOpenAI.mockResolvedValueOnce({
			output_parsed: {
				lesson: "UPDATED: Advanced trigonometry with unit circle focus",
				knowledgeGap:
					"UPDATED: Student needs practice with radians and special angles",
			},
		} as any);

		await calculateScore({ userId: user.id }, evaluation.id);
		await generatePersonalizedLesson({ userId: user.id }, evaluation.id);

		// Query what student actually studied and their performance
		const studyRecord = await testDb
			.selectFrom("evaluations as e")
			.innerJoin("questions as q", "q.evalId", "e.id")
			.innerJoin("answers as a", "a.questionId", "q.id")
			.select([
				"e.lesson as studiedContent",
				"e.knowledgeGap as studiedGap",
				"e.score as finalScore",
				"a.answerText",
				"a.feedback",
			])
			.where("e.id", "=", evaluation.id)
			.executeTakeFirst();

		// This should accurately reflect what happened during the study session
		expect(studyRecord?.studiedContent).toBe(
			"Trigonometry basics: sin, cos, tan functions",
		);
		expect(studyRecord?.studiedGap).toBe(
			"Student needs to understand unit circle",
		);
		expect(studyRecord?.finalScore).toBe(75);
		expect(studyRecord?.answerText).toBe(
			"Sin and cos are complementary functions",
		);
		expect(studyRecord?.feedback).toBe(
			"Good start, but missing key details about unit circle",
		);

		// The new evaluation should have updated content for future study
		const nextStudyContent = await testDb
			.selectFrom("evaluations")
			.select(["lesson", "knowledgeGap"])
			.where("loId", "=", lo.id)
			.where("userId", "=", user.id)
			.where("gradedAt", "is", null)
			.executeTakeFirst();

		expect(nextStudyContent?.lesson).toBe(
			"UPDATED: Advanced trigonometry with unit circle focus",
		);
		expect(nextStudyContent?.knowledgeGap).toBe(
			"UPDATED: Student needs practice with radians and special angles",
		);
	});

	it("should support analytics on learning content effectiveness", async () => {
		const user = await createTestUser();
		const title = await createTestTitle();
		const chapter = await createTestChapter(title.id);
		const lo = await createTestLearningObjective(chapter.id);

		// Create evaluation with specific lesson content to test
		const evaluation = await createTestEvaluation(user.id, lo.id, {
			lesson:
				"Method A: Learning fractions through pizza slicing visualization",
			knowledgeGap: "Student struggles with fraction comparisons",
		});

		const question = await createTestQuestion(evaluation.id, {
			type: "multiple_choice",
			text: "Which is larger: 3/4 or 5/8?",
			options: ["3/4", "5/8", "They are equal", "Cannot determine"],
			correctOption: 0,
		});

		await createTestAnswer(question.id, user.id, {
			selectedOption: 0, // Correct answer
			isCorrect: true,
		});

		const { openai } = await import("../../../../src/lib/openai/common");
		const mockOpenAI = vi.mocked(openai.responses.parse);

		// First call: calculateScore returns just the score
		mockOpenAI.mockResolvedValueOnce({
			output_parsed: {
				score: 90,
			},
		} as any);

		// Second call: generatePersonalizedLesson returns lesson and knowledgeGap
		mockOpenAI.mockResolvedValueOnce({
			output_parsed: {
				lesson: "Method B: Learning fractions through decimal conversion",
				knowledgeGap: "Student ready for advanced fraction operations",
			},
		} as any);

		await calculateScore({ userId: user.id }, evaluation.id);
		await generatePersonalizedLesson({ userId: user.id }, evaluation.id);

		// Analytics query: How effective was "Method A" lesson?
		const lessonEffectiveness = await testDb
			.selectFrom("evaluations as e")
			.select(["e.lesson", "e.score", "e.gradedAt"])
			.where("e.lesson", "like", "%Method A%")
			.where("e.gradedAt", "is not", null)
			.where("e.userId", "=", user.id)
			.execute();

		expect(lessonEffectiveness).toHaveLength(1);
		expect(lessonEffectiveness[0].lesson).toContain(
			"Method A: Learning fractions through pizza slicing",
		);
		expect(lessonEffectiveness[0].score).toBe(90);

		// This data could be used to determine:
		// - Which lesson formats work best
		// - Whether certain content leads to better outcomes
		// - How to improve lesson generation prompts
		// - Student learning pattern analysis
	});
});
