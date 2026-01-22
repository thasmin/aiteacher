import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ensureAllTitlePricesInitialized,
	processAllTitlePriceUpdates,
} from "../../../src/workers/priceUpdateJob";

// Mock the database
const mockExecute = vi.fn();
const mockExecuteTakeFirst = vi.fn();

vi.mock("../../../src/lib/db/db", () => ({
	default: {
		selectFrom: vi.fn(() => ({
			select: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			execute: mockExecute,
			executeTakeFirst: mockExecuteTakeFirst,
		})),
		insertInto: vi.fn(() => ({
			values: vi.fn().mockReturnThis(),
			onConflict: vi.fn(() => ({
				columns: vi.fn(() => ({
					doUpdateSet: vi.fn().mockReturnThis(),
				})),
			})),
			execute: vi.fn().mockResolvedValue([]),
		})),
	},
}));

// Mock pricing functions
const mockCheckPricesNeedUpdate = vi.fn();
const mockUpdateTitlePrices = vi.fn();
const mockInitializeAllTitlePrices = vi.fn();

vi.mock("../../../src/lib/pricing", () => ({
	checkPricesNeedUpdate: (...args: unknown[]) =>
		mockCheckPricesNeedUpdate(...args),
	updateTitlePrices: (...args: unknown[]) => mockUpdateTitlePrices(...args),
	initializeAllTitlePrices: (...args: unknown[]) =>
		mockInitializeAllTitlePrices(...args),
}));

// Mock logging
vi.mock("../../../postgres/utils", () => ({
	log: vi.fn(),
	logError: vi.fn(),
	notifyBugsnag: vi.fn(),
}));

describe("priceUpdateJob", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.clearAllMocks();
	});

	describe("processAllTitlePriceUpdates", () => {
		it("should return zeros when no titles exist", async () => {
			mockExecute.mockResolvedValue([]);

			const result = await processAllTitlePriceUpdates();

			expect(result).toEqual({ checked: 0, updated: 0, failed: 0 });
		});

		it("should check all titles and not update when no changes needed", async () => {
			mockExecute.mockResolvedValue([
				{ id: 1, name: "Title 1" },
				{ id: 2, name: "Title 2" },
			]);
			mockCheckPricesNeedUpdate.mockResolvedValue([]);

			const result = await processAllTitlePriceUpdates();

			expect(result).toEqual({ checked: 2, updated: 0, failed: 0 });
			expect(mockCheckPricesNeedUpdate).toHaveBeenCalledTimes(2);
			expect(mockUpdateTitlePrices).not.toHaveBeenCalled();
		});

		it("should update prices when currencies need updating", async () => {
			mockExecute.mockResolvedValue([
				{ id: 1, name: "Title 1" },
				{ id: 2, name: "Title 2" },
			]);
			mockCheckPricesNeedUpdate
				.mockResolvedValueOnce(["EUR", "GBP"]) // Title 1 needs update
				.mockResolvedValueOnce([]); // Title 2 doesn't
			mockUpdateTitlePrices.mockResolvedValue(18);

			const result = await processAllTitlePriceUpdates();

			expect(result).toEqual({ checked: 2, updated: 1, failed: 0 });
			expect(mockUpdateTitlePrices).toHaveBeenCalledTimes(1);
			expect(mockUpdateTitlePrices).toHaveBeenCalledWith(1);
		});

		it("should continue processing on individual title failure", async () => {
			mockExecute.mockResolvedValue([
				{ id: 1, name: "Title 1" },
				{ id: 2, name: "Title 2" },
			]);
			mockCheckPricesNeedUpdate
				.mockRejectedValueOnce(new Error("Database error"))
				.mockResolvedValueOnce(["EUR"]);
			mockUpdateTitlePrices.mockResolvedValue(18);

			const result = await processAllTitlePriceUpdates();

			expect(result).toEqual({ checked: 2, updated: 1, failed: 1 });
		});
	});

	describe("ensureAllTitlePricesInitialized", () => {
		it("should call initializeAllTitlePrices", async () => {
			mockInitializeAllTitlePrices.mockResolvedValue(undefined);

			await ensureAllTitlePricesInitialized();

			expect(mockInitializeAllTitlePrices).toHaveBeenCalledTimes(1);
		});

		it("should handle errors gracefully", async () => {
			mockInitializeAllTitlePrices.mockRejectedValue(new Error("Init error"));

			// Should not throw
			await expect(
				ensureAllTitlePricesInitialized(),
			).resolves.toBeUndefined();
		});
	});
});
