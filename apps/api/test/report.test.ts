import type { InterviewReport } from '@interview360/contracts';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { extractDocument } from '../src/documents/extract.js';
import { printPdf } from '../src/reports/browser.js';
import { reportHtml } from '../src/reports/template.js';

const question = (index: number, change: Partial<InterviewReport['questions'][number]> = {}): InterviewReport['questions'][number] => ({
  id: String(index), question: `प्रश्न ${index}: मरीज़ को दवा देने से पहले आप क्या जाँचेंगे?`, answer: 'मैं पहले नाम और दवा की मात्रा जाँचूँगी, फिर वरिष्ठ नर्स से पुष्टि करूँगी।',
  competency: 'Patient safety', score: 72, confidence: 'MEDIUM', correctPoints: ['नाम की जाँच', 'मात्रा की जाँच'], missingPoints: ['एलर्जी के बारे में नहीं पूछा'],
  improvements: ['एक वास्तविक उदाहरण दें'], improvedAnswer: 'मैं पाँच बातें जाँचती हूँ: मरीज़, दवा, मात्रा, समय और तरीका।', idealApproach: 'क्रम से बताएँ और कारण दें।', learningTopics: ['Medication safety'], ...change,
});
const report: InterviewReport = {
  overallScore: 68, confidence: 'MEDIUM', simulated: true, createdAt: '2026-12-31T10:00:00.000Z', summary: 'आपने सुरक्षा के मुख्य कदम बताए। उदाहरण कम थे।',
  strengths: ['जाँच का क्रम साफ़ था'], weaknesses: ['एलर्जी का ज़िक्र नहीं हुआ'],
  competencies: [
    { name: 'Patient safety', weight: 60, score: 72, confidence: 'MEDIUM', evidence: ['नाम और दवा की मात्रा'] },
    { name: 'Teamwork', weight: 40, score: null, confidence: 'LOW', evidence: [] },
  ],
  questions: [question(1), question(2, { answer: '| Step | Why |\n|---|---|\n| Label | Right dose |\n\n```\nSELECT 1;\n```' }), question(3, { score: null, answer: '' })],
};
const details = { appName: 'Interview360 AI', name: 'Asha <b>Kulkarni</b>', role: 'Staff nurse', type: 'HR' as const, contentLanguage: 'hi', report };

describe('printed reports', () => {
  it('escapes everything people and models write', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(1)> [link](javascript:alert(1))';
    const html = reportHtml({ ...details, role: hostile, report: { ...report, summary: hostile, strengths: [hostile], questions: [question(1, { question: hostile, answer: hostile, idealApproach: hostile })] } }, 'en');
    expect(html).not.toMatch(/<script|<img|<b>Kulkarni|href="javascript/i);
  });

  it('prints Hindi content without loading anything from the network', async () => {
    let loads = 0;
    const server = createServer((_, response) => { loads++; response.end(); });
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    const { port } = server.address() as { port: number };
    const answer = `![pixel](http://127.0.0.1:${port}/a.png) मेरा उत्तर`;
    const content = await printPdf(reportHtml({ ...details, report: { ...report, questions: [...report.questions, question(4, { answer })] } }, 'hi'), process.env.PDF_BROWSER);
    server.close();
    if (process.env.PDF_SAMPLE) writeFileSync(process.env.PDF_SAMPLE, content);
    const text = await extractDocument(content, 'pdf');
    for (const part of ['Staff nurse', '68', 'Right dose', 'Teamwork']) expect(text).toContain(part);
    expect(text).toMatch(/[\u0900-\u097f]{3}/);
    expect(loads).toBe(0);
  }, 60_000);
});
