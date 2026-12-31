import type { AppConfig } from '@interview360/config';
import type { UiLocale } from '@interview360/contracts';
import type { PrismaClient } from '@interview360/db';
import type { FileStore } from '../documents/file-store.js';
import { readReport } from '../interview/evaluation.service.js';
import { printPdf } from './browser.js';
import { reportHtml } from './template.js';

const waiting = { in: ['PENDING' as const, 'PROCESSING' as const] };

/** Used by the worker. `key` names one request, so a newer request makes an older job stop without effect. */
export class ReportPrinter {
  constructor(private readonly db: PrismaClient, private readonly files: FileStore, private readonly config: Pick<AppConfig, 'APP_NAME' | 'PDF_BROWSER'>) {}

  async run(key: string, locale: UiLocale): Promise<void> {
    const where = { storageKey: key, status: waiting };
    const { count } = await this.db.feedbackReport.updateMany({ where, data: { status: 'PROCESSING' } });
    if (count === 0) return;
    const { evaluation: { session } } = await this.db.feedbackReport.findUniqueOrThrow({
      where: { storageKey: key },
      select: { evaluation: { select: { session: { select: { id: true, userId: true, roleTitle: true, type: true, language: true, user: { select: { name: true } } } } } } },
    });
    const report = await readReport(this.db, session.userId, session.id);
    if (!report) return;
    const html = reportHtml({ appName: this.config.APP_NAME, name: session.user.name, role: session.roleTitle, type: session.type, contentLanguage: session.language.toLowerCase(), report }, locale);
    await this.files.write(key, await printPdf(html, this.config.PDF_BROWSER));
    const saved = await this.db.feedbackReport.updateMany({ where, data: { status: 'READY' } });
    if (saved.count === 0) await this.files.remove(key);
  }

  async fail(key: string): Promise<void> {
    await this.db.feedbackReport.updateMany({ where: { storageKey: key, status: waiting }, data: { status: 'FAILED' } });
    await this.files.remove(key);
  }
}
