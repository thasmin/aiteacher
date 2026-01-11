import { describe, expect, it } from "vitest";
import * as z from "zod/v4";

/**
 * Tests for LLM Operation Schema Validation
 *
 * These tests validate that the Zod schemas used for ALU operations
 * correctly validate input and output data. Since we can't call the actual
 * LLM during tests, we test the schema configurations themselves.
 */

describe("ALU LLM Operations - Schema Validation", () => {
	describe("zones response schema", () => {
		const zonesResponseSchema = z.object({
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
		});

		it("should accept valid zones response", () => {
			const validResponse = {
				zones: [
					{
						name: "Test Zone",
						description: "A test zone description",
						alus: [
							{
								name: "ALU 1",
								coreConcepts: ["Concept A", "Concept B", "Concept C"],
							},
							{
								name: "ALU 2",
								coreConcepts: ["Concept D", "Concept E", "Concept F"],
							},
							{
								name: "ALU 3",
								coreConcepts: ["Concept G", "Concept H", "Concept I"],
							},
						],
					},
				],
			};

			const result = zonesResponseSchema.safeParse(validResponse);
			expect(result.success).toBe(true);
		});

		it("should reject zones with too few ALUs", () => {
			const invalidResponse = {
				zones: [
					{
						name: "Test Zone",
						description: "A test zone",
						alus: [
							{ name: "ALU 1", coreConcepts: ["A", "B", "C"] },
							{ name: "ALU 2", coreConcepts: ["D", "E", "F"] },
							// Only 2 ALUs, minimum is 3
						],
					},
				],
			};

			const result = zonesResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject zones with too many ALUs", () => {
			const invalidResponse = {
				zones: [
					{
						name: "Test Zone",
						description: "A test zone",
						alus: Array.from({ length: 10 }, (_, i) => ({
							name: `ALU ${i + 1}`,
							coreConcepts: ["A", "B", "C"],
						})),
					},
				],
			};

			const result = zonesResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject ALUs with too few core concepts", () => {
			const invalidResponse = {
				zones: [
					{
						name: "Test Zone",
						description: "A test zone",
						alus: [
							{ name: "ALU 1", coreConcepts: ["A", "B"] }, // Only 2, minimum is 3
							{ name: "ALU 2", coreConcepts: ["A", "B", "C"] },
							{ name: "ALU 3", coreConcepts: ["A", "B", "C"] },
						],
					},
				],
			};

			const result = zonesResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject ALUs with too many core concepts", () => {
			const invalidResponse = {
				zones: [
					{
						name: "Test Zone",
						description: "A test zone",
						alus: [
							{
								name: "ALU 1",
								coreConcepts: ["A", "B", "C", "D", "E", "F"], // 6 concepts, max is 5
							},
							{ name: "ALU 2", coreConcepts: ["A", "B", "C"] },
							{ name: "ALU 3", coreConcepts: ["A", "B", "C"] },
						],
					},
				],
			};

			const result = zonesResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});
	});

	describe("aluScenario response schema", () => {
		const aluScenarioResponseSchema = z.object({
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
			keyLearningPoints: z.array(z.string()).min(3).max(5),
			learningObjectives: z
				.array(
					z.object({
						name: z.string(),
						description: z.string(),
						successCriteria: z.array(z.string()).min(2).max(4),
					}),
				)
				.min(3)
				.max(4),
		});

		it("should accept valid aluScenario response with text nodes", () => {
			const validResponse = {
				scenarioNodes: [
					{ type: "text", content: "This is the scenario text." },
				],
				keyLearningPoints: ["Point 1", "Point 2", "Point 3"],
				learningObjectives: [
					{
						name: "LO 1",
						description: "Description 1",
						successCriteria: ["Criterion 1", "Criterion 2"],
					},
					{
						name: "LO 2",
						description: "Description 2",
						successCriteria: ["Criterion 3", "Criterion 4"],
					},
					{
						name: "LO 3",
						description: "Description 3",
						successCriteria: ["Criterion 5", "Criterion 6"],
					},
				],
			};

			const result = aluScenarioResponseSchema.safeParse(validResponse);
			expect(result.success).toBe(true);
		});

		it("should accept valid aluScenario response with image nodes", () => {
			const validResponse = {
				scenarioNodes: [
					{ type: "text", content: "Introduction text." },
					{
						type: "image",
						description: "A diagram showing architecture",
						altText: "Architecture diagram",
					},
					{ type: "text", content: "More explanation." },
				],
				keyLearningPoints: ["Point 1", "Point 2", "Point 3"],
				learningObjectives: [
					{
						name: "LO 1",
						description: "Description 1",
						successCriteria: ["Criterion 1", "Criterion 2"],
					},
					{
						name: "LO 2",
						description: "Description 2",
						successCriteria: ["Criterion 3", "Criterion 4"],
					},
					{
						name: "LO 3",
						description: "Description 3",
						successCriteria: ["Criterion 5", "Criterion 6"],
					},
				],
			};

			const result = aluScenarioResponseSchema.safeParse(validResponse);
			expect(result.success).toBe(true);
		});

		it("should reject too few learning objectives", () => {
			const invalidResponse = {
				scenarioNodes: [{ type: "text", content: "Scenario" }],
				keyLearningPoints: ["Point 1", "Point 2", "Point 3"],
				learningObjectives: [
					{
						name: "LO 1",
						description: "Description 1",
						successCriteria: ["Criterion 1", "Criterion 2"],
					},
					{
						name: "LO 2",
						description: "Description 2",
						successCriteria: ["Criterion 3", "Criterion 4"],
					},
					// Only 2 LOs, minimum is 3
				],
			};

			const result = aluScenarioResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject too many learning objectives", () => {
			const invalidResponse = {
				scenarioNodes: [{ type: "text", content: "Scenario" }],
				keyLearningPoints: ["Point 1", "Point 2", "Point 3"],
				learningObjectives: [
					{ name: "LO 1", description: "D1", successCriteria: ["C1", "C2"] },
					{ name: "LO 2", description: "D2", successCriteria: ["C3", "C4"] },
					{ name: "LO 3", description: "D3", successCriteria: ["C5", "C6"] },
					{ name: "LO 4", description: "D4", successCriteria: ["C7", "C8"] },
					{ name: "LO 5", description: "D5", successCriteria: ["C9", "C10"] }, // 5 LOs, max is 4
				],
			};

			const result = aluScenarioResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject LOs with too few success criteria", () => {
			const invalidResponse = {
				scenarioNodes: [{ type: "text", content: "Scenario" }],
				keyLearningPoints: ["Point 1", "Point 2", "Point 3"],
				learningObjectives: [
					{
						name: "LO 1",
						description: "Description 1",
						successCriteria: ["Only one criterion"], // Minimum is 2
					},
					{ name: "LO 2", description: "D2", successCriteria: ["C1", "C2"] },
					{ name: "LO 3", description: "D3", successCriteria: ["C3", "C4"] },
				],
			};

			const result = aluScenarioResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject invalid node types", () => {
			const invalidResponse = {
				scenarioNodes: [
					{ type: "video", url: "http://example.com" }, // Invalid type
				],
				keyLearningPoints: ["Point 1", "Point 2", "Point 3"],
				learningObjectives: [
					{ name: "LO 1", description: "D1", successCriteria: ["C1", "C2"] },
					{ name: "LO 2", description: "D2", successCriteria: ["C3", "C4"] },
					{ name: "LO 3", description: "D3", successCriteria: ["C5", "C6"] },
				],
			};

			const result = aluScenarioResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});
	});

	describe("aluQuestions response schema", () => {
		const aluQuestionsResponseSchema = z.object({
			questions: z.array(
				z.object({
					num: z.number().min(1).max(5),
					text: z.string(),
					options: z.array(z.string()).length(4),
					correctOption: z.number().min(0).max(3),
					hint: z.string(),
					loWeights: z.array(
						z.object({
							loNum: z.number(),
							weight: z.number().min(0).max(1),
						}),
					),
				}),
			),
		});

		it("should accept valid aluQuestions response", () => {
			const validResponse = {
				questions: [
					{
						num: 1,
						text: "What is the capital of France?",
						options: ["London", "Paris", "Berlin", "Madrid"],
						correctOption: 1,
						hint: "Think about the city known for the Eiffel Tower.",
						loWeights: [
							{ loNum: 1, weight: 0.7 },
							{ loNum: 2, weight: 0.3 },
						],
					},
					{
						num: 2,
						text: "What is 2 + 2?",
						options: ["3", "4", "5", "6"],
						correctOption: 1,
						hint: "Count on your fingers.",
						loWeights: [{ loNum: 1, weight: 1.0 }],
					},
				],
			};

			const result = aluQuestionsResponseSchema.safeParse(validResponse);
			expect(result.success).toBe(true);
		});

		it("should reject questions with wrong number of options", () => {
			const invalidResponse = {
				questions: [
					{
						num: 1,
						text: "Question?",
						options: ["A", "B", "C"], // Only 3 options, requires exactly 4
						correctOption: 0,
						hint: "Hint",
						loWeights: [{ loNum: 1, weight: 1.0 }],
					},
				],
			};

			const result = aluQuestionsResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject questions with invalid correctOption", () => {
			const invalidResponse = {
				questions: [
					{
						num: 1,
						text: "Question?",
						options: ["A", "B", "C", "D"],
						correctOption: 4, // Out of range (0-3)
						hint: "Hint",
						loWeights: [{ loNum: 1, weight: 1.0 }],
					},
				],
			};

			const result = aluQuestionsResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject questions with invalid weight values", () => {
			const invalidResponse = {
				questions: [
					{
						num: 1,
						text: "Question?",
						options: ["A", "B", "C", "D"],
						correctOption: 0,
						hint: "Hint",
						loWeights: [{ loNum: 1, weight: 1.5 }], // Weight > 1.0
					},
				],
			};

			const result = aluQuestionsResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject questions with negative weight", () => {
			const invalidResponse = {
				questions: [
					{
						num: 1,
						text: "Question?",
						options: ["A", "B", "C", "D"],
						correctOption: 0,
						hint: "Hint",
						loWeights: [{ loNum: 1, weight: -0.5 }], // Negative weight
					},
				],
			};

			const result = aluQuestionsResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject questions with invalid num", () => {
			const invalidResponse = {
				questions: [
					{
						num: 0, // Min is 1
						text: "Question?",
						options: ["A", "B", "C", "D"],
						correctOption: 0,
						hint: "Hint",
						loWeights: [{ loNum: 1, weight: 1.0 }],
					},
				],
			};

			const result = aluQuestionsResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should reject questions missing hint", () => {
			const invalidResponse = {
				questions: [
					{
						num: 1,
						text: "Question?",
						options: ["A", "B", "C", "D"],
						correctOption: 0,
						// Missing hint
						loWeights: [{ loNum: 1, weight: 1.0 }],
					},
				],
			};

			const result = aluQuestionsResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});
	});

	describe("aluFlashcards response schema", () => {
		const aluFlashcardsResponseSchema = z.object({
			flashcards: z.array(
				z.object({
					front: z.string(),
					back: z.string(),
					justification: z.string(),
				}),
			),
		});

		it("should accept valid aluFlashcards response", () => {
			const validResponse = {
				flashcards: [
					{
						front: "What is the capital of France?",
						back: "Paris",
						justification: "This reinforces knowledge of European capitals.",
					},
					{
						front: "What is 2 + 2?",
						back: "4",
						justification: "Basic arithmetic practice.",
					},
				],
			};

			const result = aluFlashcardsResponseSchema.safeParse(validResponse);
			expect(result.success).toBe(true);
		});

		it("should reject flashcards missing justification", () => {
			const invalidResponse = {
				flashcards: [
					{
						front: "Question?",
						back: "Answer",
						// Missing justification
					},
				],
			};

			const result = aluFlashcardsResponseSchema.safeParse(invalidResponse);
			expect(result.success).toBe(false);
		});

		it("should accept empty flashcards array", () => {
			const validResponse = {
				flashcards: [],
			};

			const result = aluFlashcardsResponseSchema.safeParse(validResponse);
			expect(result.success).toBe(true);
		});
	});

	describe("zones input parameters schema", () => {
		const zonesParamsSchema = z.object({
			titleName: z.string(),
		});

		it("should accept valid parameters", () => {
			const result = zonesParamsSchema.safeParse({
				titleName: "AWS Certified Solutions Architect",
			});
			expect(result.success).toBe(true);
		});

		it("should reject missing titleName", () => {
			const result = zonesParamsSchema.safeParse({});
			expect(result.success).toBe(false);
		});

		it("should reject non-string titleName", () => {
			const result = zonesParamsSchema.safeParse({ titleName: 123 });
			expect(result.success).toBe(false);
		});
	});

	describe("aluScenario input parameters schema", () => {
		const aluScenarioParamsSchema = z.object({
			titleName: z.string(),
			zoneName: z.string(),
			zoneDescription: z.string(),
			aluName: z.string(),
			coreConcepts: z.string(),
		});

		it("should accept valid parameters", () => {
			const result = aluScenarioParamsSchema.safeParse({
				titleName: "AWS Certified Solutions Architect",
				zoneName: "Networking",
				zoneDescription: "AWS networking fundamentals",
				aluName: "VPC Peering",
				coreConcepts: "- VPC basics\n- Peering connections\n- Route tables",
			});
			expect(result.success).toBe(true);
		});

		it("should reject missing parameters", () => {
			const result = aluScenarioParamsSchema.safeParse({
				titleName: "Title",
				// Missing other required fields
			});
			expect(result.success).toBe(false);
		});
	});

	describe("aluQuestions input parameters schema", () => {
		const aluQuestionsParamsSchema = z.object({
			titleName: z.string(),
			zoneName: z.string(),
			aluName: z.string(),
			scenario: z.string(),
			coreConcepts: z.string(),
			keyLearningPoints: z.string(),
			losFormatted: z.string(),
		});

		it("should accept valid parameters", () => {
			const result = aluQuestionsParamsSchema.safeParse({
				titleName: "AWS Certified Solutions Architect",
				zoneName: "Networking",
				aluName: "VPC Peering",
				scenario: "A company needs to connect two VPCs...",
				coreConcepts: "VPC basics, Peering",
				keyLearningPoints: "- VPC peering is not transitive",
				losFormatted: "1. LO 1: Description",
			});
			expect(result.success).toBe(true);
		});

		it("should reject missing scenario", () => {
			const result = aluQuestionsParamsSchema.safeParse({
				titleName: "Title",
				zoneName: "Zone",
				aluName: "ALU",
				// Missing scenario
				coreConcepts: "Concepts",
				keyLearningPoints: "Points",
				losFormatted: "LOs",
			});
			expect(result.success).toBe(false);
		});
	});
});
