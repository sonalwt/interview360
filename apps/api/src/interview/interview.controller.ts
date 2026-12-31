import { AnswerInput, InterviewConfig, uiLocales } from '@interview360/contracts';
import { type PrismaClient } from '@interview360/db';
import { Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Inject, NotFoundException, Param, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { type CurrentUser, User } from '../common/access.js';
import { ZodPipe } from '../common/http.js';
import { DB } from '../tokens.js';
import { ReportService } from '../reports/report.service.js';
import { InterviewService } from './interview.service.js';

const Id = new ZodPipe(z.uuid());
const MAX_TEMPLATES = 20;
const FileRequest = z.object({ locale: z.enum(uiLocales) });
const TemplateInput = z.object({ name: z.string().trim().min(1).max(80), config: InterviewConfig });

@ApiTags('Interviews')
@Controller('v1/interviews')
export class InterviewController {
  constructor(@Inject(InterviewService) private readonly interviews: InterviewService, @Inject(ReportService) private readonly reports: ReportService) {}

  @Get('options')
  options(@User() user: CurrentUser) {
    return this.interviews.options(user.id);
  }

  @Get()
  list(@User() user: CurrentUser, @Query('cursor', new ZodPipe(z.uuid().optional())) cursor?: string) {
    return this.interviews.list(user.id, cursor);
  }

  @Post()
  create(@User() user: CurrentUser, @Body(new ZodPipe(InterviewConfig)) config: InterviewConfig) {
    return this.interviews.create(user, config);
  }

  @Get(':id')
  view(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.interviews.view(user.id, id);
  }

  @Post(':id/start')
  @HttpCode(200)
  start(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.interviews.start(user, id);
  }

  @Post(':id/answers')
  @HttpCode(200)
  answer(@User() user: CurrentUser, @Param('id', Id) id: string, @Body(new ZodPipe(AnswerInput)) input: AnswerInput) {
    return this.interviews.answer(user, id, input);
  }

  @Post(':id/heartbeat')
  @HttpCode(200)
  heartbeat(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.interviews.heartbeat(user.id, id);
  }

  @Post(':id/end')
  @HttpCode(200)
  end(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.interviews.end(user.id, id);
  }

  @Get(':id/report')
  report(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.interviews.report(user.id, id);
  }

  @Post(':id/report/file')
  @HttpCode(202)
  requestFile(@User() user: CurrentUser, @Param('id', Id) id: string, @Body(new ZodPipe(FileRequest)) { locale }: z.infer<typeof FileRequest>) {
    return this.reports.request(user.id, id, locale);
  }

  @Get(':id/report/file')
  fileStatus(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.reports.status(user.id, id);
  }

  @Get(':id/report/file/download')
  @Header('cache-control', 'private, no-store')
  async download(@User() user: CurrentUser, @Param('id', Id) id: string) {
    const { content, name } = await this.reports.download(user.id, id);
    return new StreamableFile(content, { type: 'application/pdf', disposition: `attachment; filename="${name}"`, length: content.length });
  }

  @Post(':id/evaluate')
  @HttpCode(200)
  evaluate(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.interviews.evaluate(user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@User() user: CurrentUser, @Param('id', Id) id: string) {
    await this.reports.discard(user.id, id);
    return this.interviews.remove(user.id, id);
  }
}

@ApiTags('Interview templates')
@Controller('v1/interview-templates')
export class TemplateController {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  @Get()
  list(@User() user: CurrentUser) {
    return this.db.interviewTemplate.findMany({ where: { userId: user.id }, select: { id: true, name: true, config: true }, orderBy: { name: 'asc' } });
  }

  /** Saving under an existing name replaces that template. */
  @Post()
  async save(@User() user: CurrentUser, @Body(new ZodPipe(TemplateInput)) { name, config }: z.infer<typeof TemplateInput>) {
    const others = await this.db.interviewTemplate.count({ where: { userId: user.id, name: { not: name } } });
    if (others >= MAX_TEMPLATES) throw new ConflictException('You have reached the limit for saved setups.');
    return this.db.interviewTemplate.upsert({
      where: { userId_name: { userId: user.id, name } }, create: { userId: user.id, name, config }, update: { config }, select: { id: true, name: true, config: true },
    });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@User() user: CurrentUser, @Param('id', Id) id: string) {
    const { count } = await this.db.interviewTemplate.deleteMany({ where: { id, userId: user.id } });
    if (count === 0) throw new NotFoundException('Saved setup not found.');
  }
}
