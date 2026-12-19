import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { CurrentUser, Roles, type Principal } from '../common/access.js';
import { HistoryService } from './history.service.js';

// CMP-06 HistoryController (UC-21). Read only.
@Controller('history')
export class HistoryController {
  constructor(private readonly history: HistoryService) {}

  // S12 is a staff screen; a Borrower gets 403 (UC-21 E2).
  @Roles('RESOURCE_MANAGER', 'ADMIN')
  @Get()
  list(
    @Query() query: { page?: unknown; targetType?: unknown },
    @CurrentUser() user: Principal,
  ) {
    return this.history.listVisible(query, user);
  }

  @Get('requests/:id')
  request(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: Principal,
  ) {
    return this.history.requestDetail(id, user);
  }
}
