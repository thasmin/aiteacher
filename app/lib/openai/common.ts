import OpenAI from "openai";

const API_PROJECT = "proj_qW9zMOn6tfmYCRsAu2UJ18ja";
const API_KEY =
	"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";
const openai = new OpenAI({ project: API_PROJECT, apiKey: API_KEY });

export default openai;
