import * as fs from 'fs';
import * as path from 'path';
import * as mammoth from 'mammoth';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfParse = require('pdf-parse') as (dataBuffer: Buffer) => Promise<{ text: string }>;

export interface ParsedFileResult {
  title: string;
  content: string;
  sourceType: 'pdf' | 'docx' | 'txt' | 'md';
  filePath: string;
}

export async function parseFile(filePath: string): Promise<ParsedFileResult> {
  const ext = path.extname(filePath).toLowerCase();
  const baseName = path.basename(filePath, ext);

  if (!fs.existsSync(filePath)) {
    throw new Error(`文件不存在: ${filePath}`);
  }

  if (ext === '.txt' || ext === '.md' || ext === '.markdown') {
    const content = fs.readFileSync(filePath, 'utf-8');
    return {
      title: baseName,
      content: content.trim(),
      sourceType: ext === '.txt' ? 'txt' : 'md',
      filePath,
    };
  }

  if (ext === '.pdf') {
    const buffer = fs.readFileSync(filePath);
    const data = await pdfParse(buffer);
    return {
      title: baseName,
      content: (data.text || '').replace(/\r\n/g, '\n').trim(),
      sourceType: 'pdf',
      filePath,
    };
  }

  if (ext === '.docx') {
    const buffer = fs.readFileSync(filePath);
    const result = await mammoth.extractRawText({ buffer });
    return {
      title: baseName,
      content: (result.value || '').replace(/\r\n/g, '\n').trim(),
      sourceType: 'docx',
      filePath,
    };
  }

  throw new Error(`暂不支持的文件格式: ${ext}（支持 PDF / DOCX / TXT / Markdown）`);
}
