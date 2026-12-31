import { JobDescriptionInput, MAX_UPLOAD_BYTES, ResumeData } from '@interview360/contracts';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { type CurrentUser, User } from '../common/access.js';
import { ZodPipe } from '../common/http.js';
import { DocumentService, type Upload } from './document.service.js';

const Id = new ZodPipe(z.uuid());
const JobDetails = JobDescriptionInput.pick({ title: true, company: true });
// Held in memory, so nothing unchecked is written to disk.
const OneFile = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, fieldSize: 2_000, parts: 6 } }));

@ApiTags('Resumes')
@Controller('v1/resumes')
export class ResumeController {
  constructor(@Inject(DocumentService) private readonly documents: DocumentService) {}

  @Get()
  list(@User() user: CurrentUser) {
    return this.documents.resumes(user.id);
  }

  @Post()
  @ApiConsumes('multipart/form-data')
  @OneFile()
  add(@User() user: CurrentUser, @UploadedFile() file: Upload | undefined) {
    return this.documents.addResume(user.id, file);
  }

  @Get(':id')
  view(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.documents.resume(user.id, id);
  }

  @Put(':id')
  confirm(@User() user: CurrentUser, @Param('id', Id) id: string, @Body(new ZodPipe(ResumeData)) data: ResumeData) {
    return this.documents.confirm(user.id, id, data);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.documents.removeResume(user.id, id);
  }
}

@ApiTags('Job descriptions')
@Controller('v1/job-descriptions')
export class JobDescriptionController {
  constructor(@Inject(DocumentService) private readonly documents: DocumentService) {}

  @Get()
  list(@User() user: CurrentUser) {
    return this.documents.jobDescriptions(user.id);
  }

  @Post()
  add(@User() user: CurrentUser, @Body(new ZodPipe(JobDescriptionInput)) input: JobDescriptionInput) {
    return this.documents.addJobText(user.id, input);
  }

  @Post('upload')
  @ApiConsumes('multipart/form-data')
  @OneFile()
  upload(@User() user: CurrentUser, @Body(new ZodPipe(JobDetails)) details: z.infer<typeof JobDetails>, @UploadedFile() file: Upload | undefined) {
    return this.documents.addJobFile(user.id, details, file);
  }

  @Get(':id')
  view(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.documents.jobDescription(user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@User() user: CurrentUser, @Param('id', Id) id: string) {
    return this.documents.removeJob(user.id, id);
  }
}
