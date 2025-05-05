import { Latitude } from "@latitude-data/sdk";
import { z } from "zod";
import { numericIdSchema } from "../apiHelpers";

const env = z
	.object({
		LATITUDE_API_KEY: z.string(),
		LATITUDE_PROJECT_ID: numericIdSchema,
	})
	.parse(process.env);
export const latitude = new Latitude(env.LATITUDE_API_KEY, {
	projectId: env.LATITUDE_PROJECT_ID,
});
