import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES, type Principal } from '../common/access.js';
import type { Role } from '../generated/prisma/enums.js';

// Runs after SessionGuard; the role comes from the database, not the token.
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles) return true;

    const { user } = context.switchToHttp().getRequest<{ user?: Principal }>();
    if (!user || !roles.includes(user.role)) {
      throw new ForbiddenException();
    }
    return true;
  }
}
