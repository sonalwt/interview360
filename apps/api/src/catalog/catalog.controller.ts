import { CustomRoleInput } from '@interview360/contracts';
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { type CurrentUser, Roles, User } from '../common/access.js';
import { ZodPipe } from '../common/http.js';
import { CatalogService } from './catalog.service.js';

const Search = z.object({ q: z.string().trim().min(2).max(80) });
const Review = z.object({ approve: z.boolean() });

@ApiTags('Catalogue')
@Controller('v1/catalog')
export class CatalogController {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  @Get('industries')
  industries(@User() user: CurrentUser) {
    return this.catalog.industries(user.id);
  }

  @Get('industries/:id')
  industry(@User() user: CurrentUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalog.industry(user.id, id);
  }

  @Get('roles')
  search(@User() user: CurrentUser, @Query(new ZodPipe(Search)) query: z.infer<typeof Search>) {
    return this.catalog.searchRoles(user.id, query.q);
  }

  @Post('custom-roles')
  create(@User() user: CurrentUser, @Body(new ZodPipe(CustomRoleInput)) input: CustomRoleInput) {
    return this.catalog.createCustomRole(user.id, input);
  }
}

@ApiTags('Admin')
@Roles('ADMIN', 'CONTENT_MANAGER')
@Controller('v1/admin/catalog/custom-roles')
export class CatalogAdminController {
  constructor(@Inject(CatalogService) private readonly catalog: CatalogService) {}

  @Get()
  pending() {
    return this.catalog.pendingRoles();
  }

  @Post(':id/review')
  review(@User() user: CurrentUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(Review)) body: z.infer<typeof Review>) {
    return this.catalog.review(user, id, body.approve);
  }
}
