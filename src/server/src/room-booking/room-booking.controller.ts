import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Roles, type Principal } from '../common/access.js';
import {
  RoomBookingService,
  type BookingInput,
  type DecisionInput,
} from './room-booking.service.js';

@Controller('room-bookings')
export class RoomBookingController {
  constructor(private readonly bookings: RoomBookingService) {}

  @Get('rooms')
  rooms(@CurrentUser() user: Principal) {
    return this.bookings.listRooms(user);
  }

  @Get('rooms/:id/schedule')
  schedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('date') date: unknown,
    @CurrentUser() user: Principal,
  ) {
    return this.bookings.getSchedule(id, date, user);
  }

  // The requester comes from the session, never from the body (FR-06-08).
  @Roles('BORROWER')
  @Post()
  submit(
    @Body() body: BookingInput | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.bookings.submit(body ?? {}, user);
  }

  @Get()
  list(@CurrentUser() user: Principal) {
    return this.bookings.list(user);
  }

  @Roles('RESOURCE_MANAGER', 'ADMIN')
  @Post(':id/decision')
  decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DecisionInput | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.bookings.decide(id, body ?? {}, user);
  }

  @Roles('BORROWER')
  @Post(':id/cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason?: unknown } | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.bookings.cancel(id, body?.reason, user);
  }
}
