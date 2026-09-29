import { Request, Response } from 'express';
import { parse } from 'csv-parse/sync';

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export class UploadController {
  public async parseLeads(req: Request, res: Response): Promise<void> {
    if (!req.file) {
      res.status(400).json({
        success: false,
        error: 'No file uploaded. Please upload a CSV or TXT file.',
      });
      return;
    }

    const fileContent = req.file.buffer.toString('utf-8').trim();

    if (!fileContent) {
      res.status(400).json({
        success: false,
        error: 'Uploaded file is empty.',
      });
      return;
    }

    const detectedEmails = new Set<string>();
    const isCsv = req.file.originalname.toLowerCase().endsWith('.csv') || req.file.mimetype.includes('csv');

    if (isCsv) {
      try {
        const records = parse(fileContent, {
          columns: false,
          skip_empty_lines: true,
          trim: true,
        }) as string[][];

        if (records.length === 0) {
          res.status(400).json({ success: false, error: 'CSV file contains no rows.' });
          return;
        }

        // Determine if first row is header
        let emailColIndex = -1;
        const firstRow = records[0];

        for (let col = 0; col < firstRow.length; col++) {
          const header = firstRow[col].toLowerCase().replace(/[^a-z]/g, '');
          if (header.includes('email') || header.includes('recipient')) {
            emailColIndex = col;
            break;
          }
        }

        const startRow = emailColIndex !== -1 ? 1 : 0;

        for (let r = startRow; r < records.length; r++) {
          const row = records[r];
          if (emailColIndex !== -1 && row[emailColIndex]) {
            const candidate = row[emailColIndex].trim().toLowerCase();
            if (EMAIL_REGEX.test(candidate)) {
              detectedEmails.add(candidate);
            }
          } else {
            // Check all columns in row
            for (const colVal of row) {
              const candidate = colVal.trim().toLowerCase();
              if (EMAIL_REGEX.test(candidate)) {
                detectedEmails.add(candidate);
                break;
              }
            }
          }
        }
      } catch (err: any) {
        res.status(400).json({
          success: false,
          error: `Malformed CSV file: ${err.message}`,
        });
        return;
      }
    } else {
      // Plain text parsing (one per line or separated by comma/semicolon/whitespace)
      const lines = fileContent.split(/\r?\n/);
      for (const line of lines) {
        const parts = line.split(/[,\s;]+/);
        for (const part of parts) {
          const candidate = part.trim().toLowerCase();
          if (EMAIL_REGEX.test(candidate)) {
            detectedEmails.add(candidate);
          }
        }
      }
    }

    const emailList = Array.from(detectedEmails);

    if (emailList.length === 0) {
      res.status(400).json({
        success: false,
        error: 'No valid email addresses found in the uploaded file.',
      });
      return;
    }

    res.json({
      success: true,
      data: {
        count: emailList.length,
        emails: emailList,
        filename: req.file.originalname,
      },
    });
  }
}

export const uploadController = new UploadController();
