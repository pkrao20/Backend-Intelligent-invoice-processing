import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  UploadedFile,
  UseInterceptors,
  HttpCode,
  HttpStatus,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import { InvoiceService } from './invoice.service';

@Controller()
export class InvoiceController {
  private readonly logger = new Logger(InvoiceController.name);

  constructor(private readonly invoiceService: InvoiceService) {}

  @Post('upload')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (_req, file, cb) => {
          cb(null, `${uuidv4()}${extname(file.originalname)}`);
        },
      }),
      fileFilter: (_req, file, cb) => {
        const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'text/plain'];
        if (allowed.includes(file.mimetype)) {
          cb(null, true);
        } else {
          cb(new BadRequestException(`Unsupported file type: ${file.mimetype}`), false);
        }
      },
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async uploadInvoice(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: any,
  ) {
    this.logger.log(`POST /upload - file: ${file?.originalname ?? 'none'}, hasBody: ${!!body?.invoice_data}`);

    if (file) {
      return this.invoiceService.processUploadedFile(file);
    }

    if (body?.invoice_data) {
      let invoiceData: any;
      try {
        invoiceData = typeof body.invoice_data === 'string'
          ? JSON.parse(body.invoice_data)
          : body.invoice_data;
      } catch {
        throw new BadRequestException('invoice_data must be valid JSON');
      }
      return this.invoiceService.processRawJson(invoiceData);
    }

    throw new BadRequestException('Provide a file upload or invoice_data JSON body field');
  }

  @Post('reconcile/:invoice_id')
  @HttpCode(HttpStatus.OK)
  async reconcile(@Param('invoice_id') invoiceId: string) {
    this.logger.log(`POST /reconcile/${invoiceId}`);
    return this.invoiceService.reconcile(invoiceId);
  }

  @Get('report/:invoice_id')
  async getReport(@Param('invoice_id') invoiceId: string) {
    this.logger.log(`GET /report/${invoiceId}`);
    return this.invoiceService.getReport(invoiceId);
  }
}
