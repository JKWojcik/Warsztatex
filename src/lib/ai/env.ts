import { GEMINI_API_KEY, GROQ_API_KEY, GEMINI_MODEL, GROQ_STT_MODEL } from "astro:env/server";
import { DEFAULT_GEMINI_MODEL, DEFAULT_GROQ_STT_MODEL } from "@/lib/ai/config";

export interface AiEnv {
  geminiApiKey: string;
  groqApiKey: string;
  geminiModel: string;
  groqSttModel: string;
}

export const aiEnv: AiEnv = {
  geminiApiKey: GEMINI_API_KEY,
  groqApiKey: GROQ_API_KEY,
  geminiModel: GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL,
  groqSttModel: GROQ_STT_MODEL ?? DEFAULT_GROQ_STT_MODEL,
};
