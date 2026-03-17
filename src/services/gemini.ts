import { GoogleGenAI, Type } from "@google/genai";
import { Language } from "../i18n";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export const MODELS = {
  PRO: "gemini-3-flash-preview",
  FLASH: "gemini-3.1-flash-lite-preview",
};

export interface AIResponse {
  content: string;
  suggestions?: string[];
}

const getLanguageInstruction = (lang: Language) => 
  lang === 'zh-TW' ? "You MUST respond entirely in Traditional Chinese (zh-TW)." : "You MUST respond in English.";

export async function generateInitialDraft(prompt: string, lang: Language, files?: { mimeType: string; data: string }[]): Promise<string> {
  try {
    const textPrompt = `You are a bestselling author and expert writing collaborator. Based on the following prompt and any attached context, write a high-quality initial draft. Focus on engaging tone, strong structure, and clarity. DO NOT use markdown formatting (like **bold** or # headings), use plain text only. Separate paragraphs with double newlines. ${getLanguageInstruction(lang)}\n\nPrompt: ${prompt}`;
    
    let contents: any = textPrompt;
    if (files && files.length > 0) {
      contents = {
        parts: [
          { text: textPrompt },
          ...files.map(f => ({ inlineData: f }))
        ]
      };
    }

    const result = await ai.models.generateContent({
      model: MODELS.PRO,
      contents,
    });

    return result.text || "";
  } catch (error: any) {
    console.error("Gemini API Error (generateInitialDraft):", error);
    throw new Error(error.message || "Failed to generate draft");
  }
}

export async function iterateOnSection(
  fullText: string,
  selectedText: string,
  feedback: string,
  lang: Language
): Promise<string> {
  try {
    const result = await ai.models.generateContent({
      model: MODELS.PRO,
      contents: `You are a master editor and bestselling author. 
      Full Document Context:
      ---
      ${fullText}
      ---
      
      The user wants to iterate on this specific section:
      "${selectedText}"
      
      User Feedback/Direction: "${feedback}"
      
      Rewrite ONLY the selected section to incorporate the feedback. Maintain the flow and style of the overall document, but elevate the prose. Return ONLY the rewritten text, without any conversational filler. DO NOT use markdown formatting. ${getLanguageInstruction(lang)}`,
    });

    return result.text || "";
  } catch (error: any) {
    console.error("Gemini API Error (iterateOnSection):", error);
    throw new Error(error.message || "Failed to iterate on section");
  }
}

export async function getProactiveFeedback(text: string, lang: Language): Promise<{ suggestion: string; targetText: string; suggestedRewrite: string } | null> {
  if (!text || text.length < 100) return null;

  const model = ai.models.generateContent({
    model: MODELS.FLASH,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestion: { type: Type.STRING, description: "A helpful, expert-level writing critique (e.g., 'Show, don't tell', tighten pacing, strengthen verb choice)." },
          targetText: { type: Type.STRING, description: "The specific snippet of text this suggestion applies to. Must be an exact substring of the provided text." },
          suggestedRewrite: { type: Type.STRING, description: "A beautifully rewritten version of the target text incorporating the suggestion." },
        },
        required: ["suggestion", "targetText", "suggestedRewrite"],
      },
    },
    contents: `As a master editor, analyze this writing and provide ONE proactive, high-impact suggestion for improvement. Focus on advanced techniques like pacing, sensory details, active voice, or emotional resonance.
    Provide the specific text to change and a suggested rewrite.
    If the writing is already flawless, return an empty object.
    ${getLanguageInstruction(lang)}
    
    Text:
    ${text}`,
  });

  const result = await model;
  try {
    let text = result.text || "{}";
    text = text.replace(/```json/g, '').replace(/```/g, '').trim();
    const data = JSON.parse(text);
    if (data.suggestion && data.targetText && data.suggestedRewrite) return data;
  } catch (e) {
    return null;
  }
  return null;
}
