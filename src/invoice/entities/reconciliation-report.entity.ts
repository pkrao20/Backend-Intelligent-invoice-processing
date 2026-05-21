import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import { Invoice } from './invoice.entity';

export interface Anomaly {
  type: string;
  message: string;
  expected?: number | string;
  actual?: number | string | null;
  original_invoice_id?: string;
}

@Entity('reconciliation_reports')
export class ReconciliationReport {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @OneToOne(() => Invoice, (invoice) => invoice.reconciliation_report)
  @JoinColumn({ name: 'invoice_id' })
  invoice!: Invoice;

  @Column()
  invoice_id!: string;

  @Column({ type: 'jsonb', nullable: true })
  extracted_data!: any;

  @Column({ default: 'PENDING' })
  validation_status!: string;

  @Column({ type: 'jsonb', nullable: true })
  validation_errors!: string[];

  @Column({ type: 'jsonb', nullable: true })
  matched_po!: any;

  @Column({ type: 'jsonb', nullable: true })
  anomalies!: Anomaly[];

  @Column()
  reconciliation_status!: string;

  @CreateDateColumn()
  created_at!: Date;
}
