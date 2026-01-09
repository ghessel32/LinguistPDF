import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

export const translateText = async (text: string, targetLanguage: string): Promise<string> => {
  if (!text.trim()) return "";
  
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Translate the following text to ${targetLanguage}. 
      Preserve the original formatting, paragraph structure, and any technical terms if appropriate. 
      
      CRITICAL INSTRUCTIONS:
      1. Only return the translated text without any explanations or introductory phrases.
      2. DO NOT wrap numbers, currency, or dates in dollar signs ($) unless they were originally there as currency symbols.
      3. DO NOT use LaTeX formatting or math delimiters for numbers.
      4. Keep the output as plain, readable text.
      
      ---
      ${text}
      ---`,
      config: {
        temperature: 0.3,
      }
    });

    return response.text || "Translation failed to return text.";
  } catch (error: any) {
    console.error("Gemini Translation Error:", error);
    
    // Handle specific error codes
    if (error.status === 429 || error.status === 503) {
      throw new Error("System is overloaded. Please try again later.");
    }
    
    if (error.status === 401 || error.status === 403) {
      throw new Error("API authentication failed. Please check your API key.");
    }
    
    throw new Error("Failed to translate. Please try again.");
  }
};

export const translateFromImage = async (base64Image: string, targetLanguage: string): Promise<string> => {
  try {
    // Remove the data:image/png;base64, prefix if present
    const base64Data = base64Image.replace(/^data:image\/(png|jpg|jpeg);base64,/, "");

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          inlineData: {
            mimeType: "image/png",
            data: base64Data,
          },
        },
        {
          text: `This is a page from a scanned PDF. Please perform OCR on this image and translate the entire content into ${targetLanguage}. 
          
          CRITICAL INSTRUCTIONS:
          1. Return ONLY the translated text. 
          2. Preserve the formatting and structure as much as possible. 
          3. DO NOT wrap numbers in dollar signs ($) or use LaTeX delimiters. 
          4. Keep numbers as plain digits.
          5. Do not include any metadata, descriptions of the image, or "here is the translation" prefixes.`,
        }
      ],
      config: {
        temperature: 0.3,
      }
    });

    return response.text || "Translation failed to return text.";
  } catch (error: any) {
    console.error("Gemini Vision Translation Error:", error);
    
    // Handle specific error codes
    if (error.status === 429 || error.status === 503) {
      throw new Error("System is overloaded. Please try again later.");
    }
    
    if (error.status === 401 || error.status === 403) {
      throw new Error("API authentication failed. Please check your API key.");
    }
    
    throw new Error("Failed to process the scanned page. Please ensure the image is clear.");
  }
};