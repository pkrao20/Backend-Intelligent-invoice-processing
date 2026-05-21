import { Injectable } from '@nestjs/common';
import { ExtractedInvoiceData } from '../entities/invoice.entity';
import { Anomaly } from '../entities/reconciliation-report.entity';

const AMOUNT_VARIANCE_THRESHOLD = 0.05; // 5%

@Injectable()
export class AnomalyDetectorService {
  detect(
    extractedData: ExtractedInvoiceData,
    matchedPo: any | null,
    isDuplicate: boolean,
    duplicateInvoiceId?: string,
  ): Anomaly[] {
    const anomalies: Anomaly[] = [];

    if (isDuplicate) {
      anomalies.push({
        type: 'DUPLICATE_INVOICE',
        message: `Invoice number "${extractedData.invoice_number}" was already submitted`,
        actual: extractedData.invoice_number,
        original_invoice_id: duplicateInvoiceId,
      });
    }

    if (!extractedData.po_reference) {
      anomalies.push({
        type: 'MISSING_PO_REFERENCE',
        message: 'Invoice does not contain a PO reference',
      });
    } else if (!matchedPo) {
      anomalies.push({
        type: 'MISSING_PO_REFERENCE',
        message: `PO reference "${extractedData.po_reference}" was not found in the Purchase Order dataset`,
        actual: extractedData.po_reference,
      });
    }

    if (matchedPo && extractedData.total_amount !== null) {
      const poAmount = matchedPo.total_amount as number;
      const invoiceAmount = extractedData.total_amount;
      const variance = Math.abs(invoiceAmount - poAmount) / poAmount;

      if (variance > AMOUNT_VARIANCE_THRESHOLD) {
        anomalies.push({
          type: 'AMOUNT_VARIANCE',
          message: `Invoice amount differs from PO amount by ${(variance * 100).toFixed(2)}% (threshold: 5%)`,
          expected: poAmount,
          actual: invoiceAmount,
        });
      }
    }

    return anomalies;
  }
}
