import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ResourceService } from '../catalog/resource.service.js';
import { CurrentUser, Roles, type Principal } from '../common/access.js';
import {
  EquipmentRequestService,
  type DecisionInput,
} from './equipment-request.service.js';

@Controller('equipment-requests')
export class EquipmentRequestController {
  constructor(
    private readonly requests: EquipmentRequestService,
    private readonly resources: ResourceService,
  ) {}

  @Roles('BORROWER')
  @Get('items')
  items() {
    return this.resources.listVisibleEquipment();
  }

  @Roles('BORROWER')
  @Post()
  submit(
    @Body() body: Record<string, unknown> | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.requests.submit(body ?? {}, user);
  }

  @Get()
  list(@CurrentUser() user: Principal) {
    return this.requests.list(user);
  }

  @Roles('RESOURCE_MANAGER', 'ADMIN')
  @Get('overdue')
  overdue() {
    return this.requests.listOverdue();
  }

  @Roles('RESOURCE_MANAGER', 'ADMIN')
  @Post(':id/decision')
  decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DecisionInput | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.requests.decide(id, body ?? {}, user);
  }

  @Roles('BORROWER', 'RESOURCE_MANAGER', 'ADMIN')
  @Post(':id/cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason?: unknown } | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.requests.cancel(id, body?.reason, user);
  }

  @Roles('RESOURCE_MANAGER')
  @Post(':id/pickup')
  changePickup(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: { newPickupAt?: unknown; expectedVersion?: unknown } | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.requests.changePickup(
      id,
      body?.newPickupAt,
      body?.expectedVersion,
      user,
    );
  }

  @Roles('RESOURCE_MANAGER', 'ADMIN')
  @Post(':id/handover')
  handover(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: Principal,
  ) {
    return this.requests.handover(id, user);
  }

  @Roles('RESOURCE_MANAGER', 'ADMIN')
  @Post(':id/return')
  recordReturn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { receiptConfirmed?: unknown } | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.requests.recordReturn(id, body?.receiptConfirmed, user);
  }
}
