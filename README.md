# Intelligent Invoice Processing & Reconciliation Agent

A NestJS REST API that accepts invoice uploads, extracts structured data using Google Gemini, matches against Purchase Orders, and generates a reconciliation report.

---

## Tech Stack

- **Framework**: NestJS (Node.js + TypeScript)
- **Database**: PostgreSQL (via TypeORM)
- **LLM**: Google Gemini (`gemini-flash-latest`)
- **File Storage**: Local disk (`/uploads`)

---

## Prerequisites

- Node.js >= 18
- PostgreSQL running locally
- Google Gemini API key

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create the PostgreSQL database

```bash
createdb invoice_db
```

> Or via psql:
> ```sql
> CREATE DATABASE invoice_db;
> ```

### 3. Configure environment variables

Create a `.env` file in the project root:

```env
# PostgreSQL
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=invoice_db

# Google Gemini
GEMINI_API_KEY=your_gemini_api_key_here

# Server
PORT=8080
```

| Variable | Description | Default |
|----------|-------------|---------|
| `DB_HOST` | PostgreSQL host | `localhost` |
| `DB_PORT` | PostgreSQL port | `5432` |
| `DB_USER` | PostgreSQL username | `postgres` |
| `DB_PASSWORD` | PostgreSQL password | `postgres` |
| `DB_NAME` | Database name | `invoice_db` |
| `GEMINI_API_KEY` | Google Gemini API key | — |
| `PORT` | Port the server listens on | `8080` |

### 4. Start the server

```bash
# Development (watch mode)
npm run start:dev

# Production
npm run build
npm run start:prod
```

The database tables are created automatically on startup (`synchronize: true`).

---

## API Endpoints

Base URL: `http://localhost:8080`

### `POST /upload` — Upload invoice

Accepts a file upload (PDF / image / plain text) **or** a raw JSON payload.

#### Option A — File upload

```bash
curl -X POST http://localhost:8080/upload \
  -F "file=@/path/to/invoice.pdf;type=application/pdf"
```

```bash
# Plain text file
curl -X POST http://localhost:8080/upload \
  -F "file=@/path/to/invoice.txt;type=text/plain"
```

```bash
# Image
curl -X POST http://localhost:8080/upload \
  -F "file=@/path/to/invoice.png;type=image/png"
```

**Sample response (200):**

```json
{
  "invoice_id": "a3f1c2d4-89ab-4e12-b456-789012345678",
  "extracted_data": {
    "vendor_name": "TechSupply Co.",
    "invoice_number": "INV-2026-0042",
    "invoice_date": "2026-01-10",
    "line_items": [
      { "description": "Laptop Stand", "qty": 2, "unit_price": 45.00 },
      { "description": "USB Hub", "qty": 5, "unit_price": 25.00 }
    ],
    "total_amount": 12500.00,
    "currency": "USD",
    "po_reference": "PO-1001"
  }
}
```

#### Option B — Raw JSON payload

Use this when you already have the structured invoice data and want to skip Gemini extraction.

```bash
curl -X POST http://localhost:8080/upload \
  -H "Content-Type: application/json" \
  -d '{
    "invoice_data": {
      "vendor_name": "TechSupply Co.",
      "invoice_number": "INV-2026-0042",
      "invoice_date": "2026-01-10",
      "line_items": [
        { "description": "Laptop Stand", "qty": 2, "unit_price": 45.00 }
      ],
      "total_amount": 12500.00,
      "currency": "USD",
      "po_reference": "PO-1001"
    }
  }'
```

---

### `POST /reconcile/:invoice_id` — Trigger reconciliation

Accepts either the **invoice UUID** (from upload response) or the **PO number** directly.

```bash
# Using invoice UUID
curl -X POST http://localhost:8080/reconcile/a3f1c2d4-89ab-4e12-b456-789012345678

# Using PO number
curl -X POST http://localhost:8080/reconcile/PO-1001
```

**Sample response — MATCHED (200):**

```json
{
  "invoice_id": "a3f1c2d4-89ab-4e12-b456-789012345678",
  "po_reference": "PO-1001",
  "validation_status": "VALID",
  "matched_po": {
    "po_number": "PO-1001",
    "vendor_name": "TechSupply Co.",
    "po_date": "2026-01-15",
    "total_amount": 12500.00,
    "currency": "USD",
    "status": "OPEN"
  },
  "anomalies": [],
  "reconciliation_status": "MATCHED"
}
```

**Sample response — PARTIAL (amount variance > 5%) (200):**

```json
{
  "invoice_id": "a3f1c2d4-89ab-4e12-b456-789012345678",
  "po_reference": "PO-1001",
  "validation_status": "VALID",
  "matched_po": {
    "po_number": "PO-1001",
    "vendor_name": "TechSupply Co.",
    "po_date": "2026-01-15",
    "total_amount": 12500.00,
    "currency": "USD",
    "status": "OPEN"
  },
  "anomalies": [
    {
      "type": "AMOUNT_VARIANCE",
      "message": "Invoice amount differs from PO amount by 8.00% (threshold: 5%)",
      "expected": 12500.00,
      "actual": 13500.00
    }
  ],
  "reconciliation_status": "PARTIAL"
}
```

**Sample response — FAILED (no PO reference) (200):**

```json
{
  "invoice_id": "a3f1c2d4-89ab-4e12-b456-789012345678",
  "po_reference": null,
  "validation_status": "VALID",
  "matched_po": null,
  "anomalies": [
    {
      "type": "MISSING_PO_REFERENCE",
      "message": "Invoice does not contain a PO reference"
    }
  ],
  "reconciliation_status": "FAILED"
}
```

**Sample response — FAILED (duplicate invoice number) (200):**

```json
{
  "invoice_id": "a3f1c2d4-89ab-4e12-b456-789012345678",
  "po_reference": "PO-1001",
  "validation_status": "VALID",
  "matched_po": { "po_number": "PO-1001", "vendor_name": "TechSupply Co." },
  "anomalies": [
    {
      "type": "DUPLICATE_INVOICE",
      "message": "Invoice number \"INV-2026-0042\" was already submitted",
      "actual": "INV-2026-0042",
      "original_invoice_id": "b1e2f3a4-0000-4444-aaaa-111122223333"
    }
  ],
  "reconciliation_status": "FAILED"
}
```

**Sample response — validation failure (422):**

```json
{
  "statusCode": 422,
  "message": {
    "invoice_id": "a3f1c2d4-89ab-4e12-b456-789012345678",
    "po_reference": null,
    "validation_status": "INVALID",
    "validation_errors": [
      "invoice_date must be in YYYY-MM-DD format",
      "total_amount must be a positive number",
      "currency is required"
    ],
    "reconciliation_status": "FAILED"
  }
}
```

---

### `GET /report/:invoice_id` — Get reconciliation report

Accepts either the **invoice UUID** or the **PO number**.

```bash
# Using invoice UUID
curl http://localhost:8080/report/a3f1c2d4-89ab-4e12-b456-789012345678

# Using PO number
curl http://localhost:8080/report/PO-1001
```

**Sample response (200):**

```json
{
  "invoice_id": "a3f1c2d4-89ab-4e12-b456-789012345678",
  "po_reference": "PO-1001",
  "extracted_data": {
    "vendor_name": "TechSupply Co.",
    "invoice_number": "INV-2026-0042",
    "invoice_date": "2026-01-10",
    "line_items": [
      { "description": "Laptop Stand", "qty": 2, "unit_price": 45.00 },
      { "description": "USB Hub", "qty": 5, "unit_price": 25.00 }
    ],
    "total_amount": 12500.00,
    "currency": "USD",
    "po_reference": "PO-1001"
  },
  "validation_status": "VALID",
  "validation_errors": [],
  "matched_po": {
    "po_number": "PO-1001",
    "vendor_name": "TechSupply Co.",
    "po_date": "2026-01-15",
    "total_amount": 12500.00,
    "currency": "USD",
    "status": "OPEN"
  },
  "anomalies": [],
  "reconciliation_status": "MATCHED",
  "created_at": "2026-05-21T07:30:00.000Z"
}
```

**Sample response — report not yet generated (404):**

```json
{
  "statusCode": 404,
  "message": "No reconciliation report found for \"PO-1001\". Run POST /reconcile/PO-1001 first."
}
```

---

## End-to-End Flow

```bash
# Step 1 — Upload an invoice file
curl -s -X POST http://localhost:8080/upload \
  -F "file=@invoice.txt;type=text/plain"
# → note the invoice_id in the response

# Step 2 — Trigger reconciliation (use UUID or PO number)
curl -s -X POST http://localhost:8080/reconcile/PO-1001

# Step 3 — Fetch the full report
curl -s http://localhost:8080/report/PO-1001
```

---

## Mock Purchase Order Dataset

The following POs are loaded as seed data (`src/data/purchase-orders.json`):

| PO Number | Vendor | Amount | Currency | Status |
|-----------|--------|--------|----------|--------|
| PO-1001 | TechSupply Co. | $12,500.00 | USD | OPEN |
| PO-1002 | CloudParts Ltd. | $8,750.50 | USD | OPEN |
| PO-1003 | DataEdge Pvt. Ltd. | $3,200.00 | USD | OPEN |
| PO-1004 | NetworkPros Inc. | $21,000.00 | USD | CLOSED |

---

## Supported File Types for Upload

| Type | MIME type |
|------|-----------|
| Plain text | `text/plain` |
| PDF | `application/pdf` |
| JPEG image | `image/jpeg` |
| PNG image | `image/png` |

---

## Reconciliation Status Values

| Status | Meaning |
|--------|---------|
| `MATCHED` | PO found, amounts within 5%, no anomalies |
| `PARTIAL` | PO found but anomalies detected (e.g. amount variance > 5%) |
| `FAILED` | Missing/unmatched PO, duplicate invoice, or validation errors |

## Anomaly Types

| Type | Trigger |
|------|---------|
| `AMOUNT_VARIANCE` | Invoice total differs from PO total by more than 5% |
| `MISSING_PO_REFERENCE` | Invoice has no `po_reference` or PO not found in dataset |
| `DUPLICATE_INVOICE` | Same `invoice_number` submitted more than once |
