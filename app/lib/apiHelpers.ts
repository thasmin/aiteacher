import { json } from "@tanstack/react-start";
import { type ZodTypeAny, z } from "zod";

type JsonReturnType<T> = ReturnType<typeof json>;
type Success<T> = { success: true; error: never; data: T };
type Error = { success: never; error: string };

export const numericIdSchema = z.string().regex(/^\d+$/).transform(Number);
export function idSchema<T extends string>(key: T) {
	return z.object({ [key]: z.string().regex(/^\d+$/).transform(Number) });
}

export async function handleApiGet<
	T extends ZodTypeAny,
	U extends Success<unknown> | Error,
>(
	description: string,
	params: Record<string, unknown>,
	schema: T,
	callback: (data: z.infer<T>) => Promise<JsonReturnType<U>>,
): Promise<JsonReturnType<U>> {
	try {
		const validatedData = schema.parse(params);
		return callback(validatedData);
	} catch (error) {
		console.error(error instanceof Error, `Error ${description}`, error);
		if (error instanceof Response) return error;
		if (error instanceof z.ZodError)
			return json(
				{ error: "Invalid request data", details: error.message },
				{ status: 400 },
			);
		return json(
			{ error: `Error ${description}: ${error.message}` },
			{ status: 500 },
		);
	}
}

export async function handleApiPost<
	T extends ZodTypeAny,
	U extends Success<unknown> | Error,
>(
	description: string,
	req: Request,
	schema: T,
	callback: (data: z.infer<T>) => Promise<JsonReturnType<U>>,
): Promise<JsonReturnType<U>> {
	try {
		return callback(schema.parse(req.json()));
	} catch (error) {
		console.error(error instanceof Error, `Error ${description}`, error);
		if (error instanceof Response) return error;
		if (error instanceof z.ZodError)
			return json(
				{ error: "Invalid request data", details: error.message },
				{ status: 400 },
			);
		return json(
			{ error: `Error ${description}: ${error.message}` },
			{ status: 500 },
		);
	}
}
