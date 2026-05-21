import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Invoice, ExtractedInvoiceData } from './entities/invoice.entity';
import { ReconciliationReport } from './entities/reconciliation-report.entity';
import { GeminiService } from './services/gemini.service';
import { InvoiceValidatorService } from './services/invoice-validator.service';
import { PoMatcherService } from './services/po-matcher.service';
import { AnomalyDetectorService } from './services/anomaly-detector.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class InvoiceService {
  private readonly logger = new Logger(InvoiceService.name);

  constructor(
    @InjectRepository(Invoice)
    private readonly invoiceRepo: Repository<Invoice>,
    @InjectRepository(ReconciliationReport)
    private readonly reportRepo: Repository<ReconciliationReport>,
    private readonly geminiService: GeminiService,
    private readonly validator: InvoiceValidatorService,
    private readonly poMatcher: PoMatcherService,
    private readonly anomalyDetector: AnomalyDetectorService,
  ) {}

  // Resolve invoice by UUID or by po_reference (e.g. "PO-1001")
  private async resolveInvoice(idOrPoNumber: string): Promise<Invoice> {
    if (UUID_REGEX.test(idOrPoNumber)) {
      const invoice = await this.invoiceRepo.findOne({
        where: { id: idOrPoNumber },
      });
      if (!invoice) {
        throw new NotFoundException(`No invoice found with id "${idOrPoNumber}"`);
      }
      return invoice;
    }

    // Treat as PO number — validate it exists in the seed data first
    const poExists = this.poMatcher.poExists(idOrPoNumber);
    if (!poExists) {
      const validPoNumbers = this.poMatcher.getAllPoNumbers();
      throw new BadRequestException(
        `"${idOrPoNumber}" is not a valid PO number. Available PO numbers: ${validPoNumbers.join(', ')}`,
      );
    }

    // Find the most recently uploaded invoice that references this PO
    const invoice = await this.invoiceRepo
      .createQueryBuilder('invoice')
      .where("invoice.extracted_data->>'po_reference' = :po", {
        po: idOrPoNumber,
      })
      .orderBy('invoice.created_at', 'DESC')
      .getOne();

    if (!invoice) {
      throw new NotFoundException(
        `No uploaded invoice found with po_reference "${idOrPoNumber}". Upload an invoice first via POST /upload`,
      );
    }

    return invoice;
  }

  async processUploadedFile(file: Express.Multer.File) {
    const invoice = this.invoiceRepo.create({
      file_path: file.path,
      original_filename: file.originalname,
      status: 'PROCESSING',
    });
    await this.invoiceRepo.save(invoice);

    try {
      const extractedData = await this.geminiService.extractFromFile(
        file.path,
        file.mimetype,
      );
      invoice.extracted_data = extractedData;
      invoice.status = 'PROCESSED';
      await this.invoiceRepo.save(invoice);

      return { invoice_id: invoice.id, extracted_data: extractedData };
    } catch (err) {
      this.logger.error(`Extraction failed for invoice ${invoice.id}`, err);
      invoice.status = 'FAILED';
      await this.invoiceRepo.save(invoice);
      throw err;
    }
  }

  async processRawJson(invoiceData: ExtractedInvoiceData) {
    const invoice = this.invoiceRepo.create({
      raw_content: JSON.stringify(invoiceData),
      extracted_data: invoiceData,
      status: 'PROCESSED',
    });
    await this.invoiceRepo.save(invoice);
    return { invoice_id: invoice.id, extracted_data: invoiceData };
  }

  async reconcile(idOrPoNumber: string) {
    const invoice = await this.resolveInvoice(idOrPoNumber);
    const invoiceId = invoice.id;

    if (!invoice.extracted_data) {
      throw new UnprocessableEntityException(
        'Invoice has no extracted data to reconcile',
      );
    }

    const extractedData = invoice.extracted_data;

    // Validate fields — AC-6: return 422 with structured error list on failure
    const validation = this.validator.validate(extractedData);
    if (!validation.valid) {
      throw new UnprocessableEntityException({
        invoice_id: invoiceId,
        po_reference: extractedData.po_reference,
        validation_status: 'INVALID',
        validation_errors: validation.errors,
        reconciliation_status: 'FAILED',
      });
    }

    // Check for duplicate invoice number
    let isDuplicate = false;
    let duplicateInvoiceId: string | undefined;
    if (extractedData.invoice_number) {
      const existing = await this.invoiceRepo
        .createQueryBuilder('invoice')
        .where("invoice.extracted_data->>'invoice_number' = :num", {
          num: extractedData.invoice_number,
        })
        .andWhere('invoice.id != :id', { id: invoiceId })
        .getOne();

      if (existing) {
        isDuplicate = true;
        duplicateInvoiceId = existing.id;
      }
    }

    // PO matching
    const { matched, po } = this.poMatcher.match(extractedData);

    // Anomaly detection
    const anomalies = this.anomalyDetector.detect(
      extractedData,
      matched ? po : null,
      isDuplicate,
      duplicateInvoiceId,
    );

    // Determine reconciliation status
    let reconciliationStatus: string;
    if (!matched || isDuplicate) {
      reconciliationStatus = 'FAILED';
    } else if (anomalies.length > 0) {
      reconciliationStatus = 'PARTIAL';
    } else {
      reconciliationStatus = 'MATCHED';
    }

    // Save or update the report
    let report = await this.reportRepo.findOne({ where: { invoice_id: invoiceId } });
    if (!report) {
      report = this.reportRepo.create({ invoice_id: invoiceId });
    }

    report.extracted_data = extractedData;
    report.validation_status = 'VALID';
    report.validation_errors = [];
    report.matched_po = po;
    report.anomalies = anomalies;
    report.reconciliation_status = reconciliationStatus;
    await this.reportRepo.save(report);

    return {
      invoice_id: invoiceId,
      po_reference: extractedData.po_reference,
      validation_status: 'VALID',
      matched_po: po,
      anomalies,
      reconciliation_status: reconciliationStatus,
    };
  }

  async getReport(idOrPoNumber: string) {
    const invoice = await this.resolveInvoice(idOrPoNumber);
    const invoiceId = invoice.id;

    const report = await this.reportRepo.findOne({
      where: { invoice_id: invoiceId },
    });
    if (!report) {
      throw new NotFoundException(
        `No reconciliation report found for "${idOrPoNumber}". Run POST /reconcile/${idOrPoNumber} first.`,
      );
    }

    return {
      invoice_id: invoiceId,
      po_reference: invoice.extracted_data?.po_reference ?? null,
      extracted_data: report.extracted_data,
      validation_status: report.validation_status,
      validation_errors: report.validation_errors,
      matched_po: report.matched_po,
      anomalies: report.anomalies,
      reconciliation_status: report.reconciliation_status,
      created_at: report.created_at,
    };
  }
}
