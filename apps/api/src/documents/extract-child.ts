// Opens untrusted files, so it runs in its own process: no environment, no writing, and it can read only its own code.
import { extractRawText } from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';

const MAX_PAGES = 30;
const chunks: Buffer[] = [];
for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
const content = Buffer.concat(chunks);

async function read(): Promise<string> {
  if (process.argv[2] === 'docx') return (await extractRawText({ buffer: content })).value;
  const pdf = await getDocumentProxy(new Uint8Array(content));
  if (pdf.numPages > MAX_PAGES) throw new Error('Too many pages');
  return (await extractText(pdf, { mergePages: false })).text.join('\n\n');
}
process.stdout.write((await read()).slice(0, 100_000), () => process.exit(0));
