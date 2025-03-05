import OpenAI from "openai";

if (!process.env.OPENAI_API_KEY) throw new Error("Missing OpenAI API Key");
if (!process.env.OPENAI_PROJECT) throw new Error("Missing OpenAI project");
const openai = new OpenAI({
	project: process.env.OPENAI_PROJECT,
	apiKey: process.env.OPENAI_API_KEY,
});

export default openai;
