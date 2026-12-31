import type { AppConfig } from '@interview360/config';
import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../common/access.js';
import { CONFIG } from '../tokens.js';

@ApiTags('Public')
@Public()
@Controller('v1')
export class PublicController {
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  @Get('sign-in-options')
  signInOptions() {
    return { google: Boolean(this.config.GOOGLE_CLIENT_ID) };
  }
}
