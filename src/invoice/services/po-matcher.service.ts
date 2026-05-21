import { Injectable } from '@nestjs/common';
import { ExtractedInvoiceData } from '../entities/invoice.entity';
import * as fs from 'fs';
import * as path from 'path';

export interface PoMatchResult {
  matched: boolean;
  po: any | null;
}

@Injectable()
export class PoMatcherService {
  private readonly purchaseOrders: any[];

  constructor() {
    const filePath = path.join(__dirname, '..', '..', 'data', 'purchase-orders.json');
    const raw = fs.readFileSync(filePath, 'utf-8');
    this.purchaseOrders = JSON.parse(raw).purchase_orders;
  }

  match(data: ExtractedInvoiceData): PoMatchResult {
    if (!data.po_reference) {
      return { matched: false, po: null };
    }

    const po = this.purchaseOrders.find((p) => p.po_number === data.po_reference);
    return { matched: !!po, po: po ?? null };
  }

  poExists(poNumber: string): boolean {
    return this.purchaseOrders.some((p) => p.po_number === poNumber);
  }

  getAllPoNumbers(): string[] {
    return this.purchaseOrders.map((p) => p.po_number);
  }
}
