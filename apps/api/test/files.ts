import { crc32 } from 'node:zlib';

/** A small, valid PDF with one line of text per entry. */
export function pdf(lines: string[]): Buffer {
  const stream = `BT /F1 11 Tf 50 780 Td 14 TL ${lines.map((line) => `(${line.replace(/[\\()]/g, '\\$&')}) Tj T*`).join(' ')} ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const at = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const table = offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(`${body}xref\n0 6\n0000000000 65535 f \n${table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF`, 'latin1');
}

/** An uncompressed archive. `declared` lets a test claim a false unpacked size. */
export function zip(files: Record<string, string>, declared?: number): Buffer {
  const locals: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const title = Buffer.from(name);
    const sizes = Buffer.alloc(12);
    sizes.writeUInt32LE(crc32(data), 0);
    sizes.writeUInt32LE(data.length, 4);
    sizes.writeUInt32LE(declared ?? data.length, 8);
    const local = Buffer.concat([Buffer.from('504b03040a0000000000000000000000'.slice(0, 28), 'hex'), sizes, Buffer.from([title.length, 0, 0, 0]), title, data]);
    index.push(Buffer.concat([Buffer.from('504b01020a000a00000000000000000000'.slice(0, 32), 'hex'), sizes, Buffer.from([title.length, 0]), Buffer.alloc(12), u32(at), title]));
    locals.push(local);
    at += local.length;
  }
  const directory = Buffer.concat(index);
  const count = Buffer.from([index.length, 0]);
  return Buffer.concat([...locals, directory, Buffer.from('504b050600000000', 'hex'), count, count, u32(directory.length), u32(at), Buffer.alloc(2)]);
}
function u32(value: number) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value);
  return buffer;
}

const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
export const docx = (lines: string[], declared?: number) => zip({
  '[Content_Types].xml': `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  '_rels/.rels': `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  'word/document.xml': `${xml}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${lines.map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`,
}, declared);
