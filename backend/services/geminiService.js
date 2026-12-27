/**
 * geminiService.js
 * ----------------
 * Google Gemini Vision API Integration for Food Label Extraction ONLY.
 * Uses @google/genai SDK with gemini-2.5-flash at temperature 0.
 * Does NOT decide safety_risk_level or verdict; auditEngine.js computes all scores.
 */

const { GoogleGenAI } = require('@google/genai');

const apiKey = process.env.GEMINI_API_KEY;
let ai = null;

if (apiKey) {
  ai = new GoogleGenAI({ apiKey });
} else {
  console.warn('⚠️ GEMINI_API_KEY is not set. Gemini Vision features will require the API key in environment.');
}

/**
 * Strips markdown code blocks (e.g. ```json ... ```) from Gemini responses.
 */
function cleanJsonString(rawText) {
  if (!rawText) return '{}';
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/i, '').replace(/\s*```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }
  return cleaned.trim();
}

/**
 * Extracts ONLY visible text fields from a food product/label image using Gemini Vision.
 * Never guesses ingredients from the product name.
 *
 * @param {Buffer} imageBuffer
 * @param {string} mimeType
 * @returns {Promise<Object>} Extracted label fields
 */
async function parseFoodLabel(imageBuffer, mimeType = 'image/jpeg') {
  if (!apiKey || !ai) {
    throw new Error('GEMINI_API_KEY is not configured in the environment variables.');
  }

  if (!imageBuffer || imageBuffer.length === 0) {
    throw new Error('Empty or invalid image buffer provided to parseFoodLabel.');
  }

  const prompt = `You are a strict OCR and structured data extractor for food packaging images.
Extract ONLY text that is visibly printed in this image.
CRITICAL RULES:
1. NEVER guess, infer, or hallucinate ingredients, expiry dates, allergens, or nutrition from the product name or brand.
2. If the ingredients list is NOT visibly printed in the image, return "ingredients": [].
3. If a barcode (EAN-13 / EAN-8 / UPC) is visible in the image, extract its digits into "barcode_number".
4. Do NOT assign any risk level or safety verdict.
5. Return ONLY raw valid JSON with this EXACT structure (no markdown ticks, no explanation):

{
  "product_name": "string or null",
  "brand": "string or null",
  "barcode_number": "string of digits or null",
  "manufacturer": "string or null",
  "mrp": "string (e.g. '₹40' or '40.00') or null",
  "net_quantity": "string (e.g. '100g', '500ml') or null",
  "manufacturing_date": "DD/MM/YYYY or MM/YYYY or null",
  "expiry_date": "DD/MM/YYYY or MM/YYYY or null",
  "ingredients": ["exact ingredient strings visibly printed, or [] if not visible"],
  "additives": ["INS/E-numbers visibly printed, or []"],
  "allergens": ["allergen declarations visibly printed, or []"],
  "fssai_license_number": "14-digit FSSAI number if visible, or null",
  "nutrition": {
    "kcal": null,
    "protein_g": null,
    "fat_g": null,
    "saturated_fat_g": null,
    "trans_fat_g": null,
    "sugar_g": null,
    "sodium_mg": null
  }
}`;

  try {
    const base64Data = imageBuffer.toString('base64');

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      config: {
        temperature: 0,
      },
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                data: base64Data,
                mimeType: mimeType || 'image/jpeg',
              },
            },
          ],
        },
      ],
    });

    const responseText = response.text;
    const jsonStr = cleanJsonString(responseText);
    const parsedData = JSON.parse(jsonStr);
    const nut = parsedData.nutrition && typeof parsedData.nutrition === 'object' ? parsedData.nutrition : {};

    return {
      product_name: parsedData.product_name || null,
      brand: parsedData.brand || null,
      barcode_number: parsedData.barcode_number ? String(parsedData.barcode_number).replace(/\D/g, '') || null : null,
      manufacturer: parsedData.manufacturer || null,
      mrp: parsedData.mrp || null,
      net_quantity: parsedData.net_quantity || null,
      manufacturing_date: parsedData.manufacturing_date || null,
      expiry_date: parsedData.expiry_date || null,
      ingredients: Array.isArray(parsedData.ingredients) ? parsedData.ingredients : [],
      additives: Array.isArray(parsedData.additives) ? parsedData.additives : [],
      allergens: Array.isArray(parsedData.allergens) ? parsedData.allergens : [],
      fssai_license_number: parsedData.fssai_license_number ? String(parsedData.fssai_license_number).replace(/\D/g, '') || null : null,
      nutrition: {
        kcal: nut.kcal !== undefined && nut.kcal !== null ? Number(nut.kcal) : null,
        protein_g: nut.protein_g !== undefined && nut.protein_g !== null ? Number(nut.protein_g) : null,
        fat_g: nut.fat_g !== undefined && nut.fat_g !== null ? Number(nut.fat_g) : null,
        saturated_fat_g: nut.saturated_fat_g !== undefined && nut.saturated_fat_g !== null ? Number(nut.saturated_fat_g) : null,
        trans_fat_g: nut.trans_fat_g !== undefined && nut.trans_fat_g !== null ? Number(nut.trans_fat_g) : null,
        sugar_g: nut.sugar_g !== undefined && nut.sugar_g !== null ? Number(nut.sugar_g) : null,
        sodium_mg: nut.sodium_mg !== undefined && nut.sodium_mg !== null ? Number(nut.sodium_mg) : null,
      },
    };
  } catch (err) {
    console.error('Gemini Vision API error:', err);
    throw new Error(`Failed to parse label with Gemini Vision: ${err.message}`);
  }
}

module.exports = {
  parseFoodLabel,
};
