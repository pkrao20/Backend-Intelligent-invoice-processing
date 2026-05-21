import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
} from 'typeorm';
import { ReconciliationReport } from './reconciliation-report.entity';

export interface LineItem {
  description: string;
  qty: number;
  unit_price: number;
}

export interface ExtractedInvoiceData {
  vendor_name: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  line_items: LineItem[];
  total_amount: number | null;
  currency: string | null;
  po_reference: string | null;
}

@Entity('invoices')
export class Invoice {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ nullable: true })
  file_path!: string;

  @Column({ nullable: true })
  original_filename!: string;

  @Column({ type: 'text', nullable: true })
  raw_content!: string;

  @Column({ default: 'PENDING' })
  status!: string;

  @Column({ type: 'jsonb', nullable: true })
  extracted_data!: ExtractedInvoiceData;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  @OneToOne(() => ReconciliationReport, (report) => report.invoice)
  reconciliation_report!: ReconciliationReport;
}
