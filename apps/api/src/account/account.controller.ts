import { ContactInput } from '@interview360/contracts';
import { Body, Controller, Get, Header, HttpCode, Inject, Ip, Post, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { type CurrentUser, Public, User } from '../common/access.js';
import { ZodPipe } from '../common/http.js';
import { AccountService } from './account.service.js';

const Confirmation = z.object({ token: z.string().min(10).max(500) });

@ApiTags('Account')
@Controller('v1')
export class AccountController {
  constructor(@Inject(AccountService) private readonly accounts: AccountService) {}

  @Get('me/export')
  @Header('cache-control', 'private, no-store')
  async export(@User() user: CurrentUser) {
    const content = Buffer.from(JSON.stringify(await this.accounts.export(user), null, 2));
    return new StreamableFile(content, { type: 'application/json', disposition: 'attachment; filename="my-data.json"', length: content.length });
  }

  @Post('me/deletion')
  @HttpCode(202)
  requestDeletion(@User() user: CurrentUser) {
    return this.accounts.requestDeletion(user);
  }

  /** Public because the emailed link may be opened on another device. The signed link is the proof. */
  @Public()
  @Post('account-deletion')
  @HttpCode(204)
  confirmDeletion(@Body(new ZodPipe(Confirmation)) { token }: z.infer<typeof Confirmation>) {
    return this.accounts.confirmDeletion(token);
  }

  @Public()
  @Post('contact')
  @HttpCode(202)
  contact(@Body(new ZodPipe(ContactInput)) input: ContactInput, @Ip() address: string) {
    return this.accounts.contact(input, address);
  }
}
