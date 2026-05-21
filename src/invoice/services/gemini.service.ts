import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { ExtractedInvoiceData } from '../entities/invoice.entity';
import * as fs from 'fs';

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly genAI: GoogleGenerativeAI;
  private readonly model: any;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY') ?? '';
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.model = this.genAI.getGenerativeModel({ model: 'gemini-flash-latest' });
  }

  async extractFromFile(filePath: string, mimeType: string): Promise<ExtractedInvoiceData> {
    const fileBuffer = fs.readFileSync(filePath);

    if (mimeType === 'text/plain') {
      return this.extractFromText(fileBuffer.toString('utf-8'));
    }

    // PDFs and images are sent as base64 inline data — Gemini 1.5 natively reads both
    const base64Data = fileBuffer.toString('base64');
    return this.extractFromBinary(base64Data, mimeType);
  }

  async extractFromText(text: string): Promise<ExtractedInvoiceData> {
    const result = await this.model.generateContent(this.buildTextPrompt(text));
    return this.parseGeminiResponse(result.response.text());
  }

  private async extractFromBinary(base64Data: string, mimeType: string): Promise<ExtractedInvoiceData> {
    const result = await this.model.generateContent([
      { inlineData: { data: base64Data, mimeType } },
      this.buildTextPrompt(''),
    ]);
    return this.parseGeminiResponse(result.response.text());
  }

  private buildTextPrompt(text: string): string {
    const context = text
      ? `Invoice content:\n${text}\n\n`
      : 'Extract from the invoice document above.\n\n';
    return `${context}Extract the following fields from this invoice and return ONLY a valid JSON object with exactly these keys:
{
  "vendor_name": "string or null",
  "invoice_number": "string or null",
  "invoice_date": "YYYY-MM-DD format string or null",
  "line_items": [{"description": "string", "qty": number, "unit_price": number}],
  "total_amount": number or null,
  "currency": "3-letter ISO code string or null",
  "po_reference": "string or null"
}

Rules:
- invoice_date must be in YYYY-MM-DD format
- total_amount must be a number (not a string)
- currency must be a valid 3-letter ISO 4217 code (e.g. USD, EUR, GBP)
- If a field is not found, use null
- line_items must be an array (empty array if none found)
- Return ONLY the JSON object, no markdown, no explanation`;
  }

  private parseGeminiResponse(responseText: string): ExtractedInvoiceData {
    const cleaned = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    try {
      return JSON.parse(cleaned) as ExtractedInvoiceData;
    } catch {
      this.logger.error('Failed to parse Gemini response', responseText);
      throw new Error('LLM returned invalid JSON');
    }
  }
}
