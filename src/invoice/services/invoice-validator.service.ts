import { Injectable } from '@nestjs/common';
import { ExtractedInvoiceData } from '../entities/invoice.entity';

const VALID_CURRENCIES = new Set([
  'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'CNY', 'INR', 'MXN',
  'NZD', 'SGD', 'HKD', 'NOK', 'SEK', 'DKK', 'ZAR', 'BRL', 'RUB', 'KRW',
]);

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

@Injectable()
export class InvoiceValidatorService {
  validate(data: ExtractedInvoiceData): ValidationResult {
    const errors: string[] = [];

    if (!data.vendor_name) errors.push('vendor_name is required');
    if (!data.invoice_number) errors.push('invoice_number is required');
    if (!data.invoice_date) {
      errors.push('invoice_date is required');
    } else if (!ISO_DATE_REGEX.test(data.invoice_date)) {
      errors.push('invoice_date must be in YYYY-MM-DD format');
    }

    if (data.total_amount === null || data.total_amount === undefined) {
      errors.push('total_amount is required');
    } else if (typeof data.total_amount !== 'number' || data.total_amount <= 0) {
      errors.push('total_amount must be a positive number');
    }

    if (!data.currency) {
      errors.push('currency is required');
    } else if (!VALID_CURRENCIES.has(data.currency.toUpperCase())) {
      errors.push(`currency "${data.currency}" is not a valid 3-letter ISO 4217 code`);
    }

    return { valid: errors.length === 0, errors };
  }
}
