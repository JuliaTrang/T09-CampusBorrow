import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Roles, type Principal } from '../common/access.js';
import {
  ResourceService,
  type ResourceInput,
  type ResourceQuery,
} from './resource.service.js';

// UC-08 and UC-09: any active RM or Admin manages the whole unit's catalog.
// Resources are never deleted (FR-02-16): withdrawal means Hidden.
@Roles('RESOURCE_MANAGER', 'ADMIN')
@Controller('resources')
export class CatalogController {
  constructor(private readonly resources: ResourceService) {}

  @Get()
  list(@Query() query: ResourceQuery) {
    return this.resources.listForStaff(query);
  }

  @Post()
  create(
    @Body() body: ResourceInput | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.resources.create(body ?? {}, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ResourceInput | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.resources.update(id, body ?? {}, user);
  }

  @Post(':id/visibility')
  setVisibility(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body:
      | { visibility?: unknown; note?: unknown; expectedVersion?: unknown }
      | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.resources.setVisibility(id, body ?? {}, user);
  }

  @Post(':id/status')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body:
      | { status?: unknown; reason?: unknown; expectedVersion?: unknown }
      | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.resources.setStatus(id, body ?? {}, user);
  }
}
