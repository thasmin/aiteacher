import OpenAI from "openai";
import { z } from "zod";

const env = z.object({ OPENAI_API_KEY: z.string() }).parse(process.env);

export const openai = new OpenAI({
	apiKey: env.OPENAI_API_KEY,
});
