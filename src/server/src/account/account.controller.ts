import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  CurrentUser,
  Public,
  Roles,
  type Principal,
} from '../common/access.js';
import { AccountService, type NewAccountInput } from './account.service.js';

@Controller('accounts')
export class AccountController {
  constructor(private readonly accounts: AccountService) {}

  // S11 Create Borrower account: no role field is read (BR-11).
  @Public()
  @Post('register')
  register(@Body() body: NewAccountInput | undefined) {
    const { role: _ignored, ...input } = body ?? {};
    return this.accounts.register(input);
  }

  @Roles('ADMIN')
  @Get()
  list() {
    return this.accounts.list();
  }

  @Roles('ADMIN')
  @Post()
  create(
    @Body() body: NewAccountInput | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.accounts.create(body ?? {}, user);
  }

  @Roles('ADMIN')
  @Post(':id/status')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { status?: unknown } | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.accounts.setStatus(id, body?.status, user);
  }

  @Roles('ADMIN')
  @Post(':id/password')
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: { password?: unknown; identityVerified?: unknown } | undefined,
    @CurrentUser() user: Principal,
  ) {
    return this.accounts.resetPassword(id, body ?? {}, user);
  }
}
