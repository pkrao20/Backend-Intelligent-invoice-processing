import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Invoice } from './entities/invoice.entity';
import { ReconciliationReport } from './entities/reconciliation-report.entity';
import { InvoiceController } from './invoice.controller';
import { InvoiceService } from './invoice.service';
import { GeminiService } from './services/gemini.service';
import { InvoiceValidatorService } from './services/invoice-validator.service';
import { PoMatcherService } from './services/po-matcher.service';
import { AnomalyDetectorService } from './services/anomaly-detector.service';

@Module({
  imports: [TypeOrmModule.forFeature([Invoice, ReconciliationReport])],
  controllers: [InvoiceController],
  providers: [
    InvoiceService,
    GeminiService,
    InvoiceValidatorService,
    PoMatcherService,
    AnomalyDetectorService,
  ],
})
export class InvoiceModule {}
