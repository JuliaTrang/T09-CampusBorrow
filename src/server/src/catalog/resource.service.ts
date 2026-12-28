import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Principal } from '../common/access.js';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';
import { expiryAt, occupiesAt, requireText } from '../equipment-loan/rules.js';
import type { Prisma, Resource } from '../generated/prisma/client.js';
import { HistoryService } from '../history/history.service.js';
import { PAGE_SIZE, requirePage } from '../history/rules.js';
import {
  optionalNote,
  requireCode,
  requireDescriptive,
  requireType,
  requireVersion,
} from './rules.js';

export const CODE_TAKEN = 'That resource code is already in use.';
export const STALE_RESOURCE =
  'This resource changed. Reload and review it before saving.';
const NEW_RESOURCE_REASON = 'Awaiting readiness confirmation';

export interface ResourceQuery {
  search?: unknown;
  type?: unknown;
  visibility?: unknown;
  status?: unknown;
  page?: unknown;
}

export interface ResourceInput {
  code?: unknown;
  type?: unknown;
  name?: unknown;
  location?: unknown;
  description?: unknown;
  capacity?: unknown;
  expectedVersion?: unknown;
}

const oneOf = <const T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
) => {
  if (value === undefined || value === '') return undefined;
  if (!allowed.includes(value as T)) {
    throw new BadRequestException(`Unknown ${field}.`);
  }
  return value as T;
};

const ACTIVE_USE = {
  where: { status: { in: ['APPROVED', 'ON_LOAN'] } },
  select: { status: true, confirmedPickupAt: true, returnDueAt: true },
} satisfies Prisma.Resource$equipmentRequestsArgs;

// Reserved and On loan are shown apart from the operational status (FR-02-04).
function usageAt(
  requests: Parameters<typeof occupiesAt>[0][],
  now: Date,
): 'RESERVED' | 'ON_LOAN' | null {
  const active = requests.find((r) => occupiesAt(r, now));
  if (!active) return null;
  return active.status === 'ON_LOAN' ? 'ON_LOAN' : 'RESERVED';
}

// CMP-03 ResourceService: catalog reads for loans and bookings, and staff
// catalog management (UC-08, UC-09; FR-02-02, FR-02-05, FR-02-07).
@Injectable()
export class ResourceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly history: HistoryService,
  ) {}

  // Every change to an item's occupancy locks its row first (ADR-004).
  async lock(id: string, tx: Tx) {
    await tx.$queryRaw`SELECT id FROM resources WHERE id = ${id}::uuid FOR UPDATE`;
    return tx.resource.findUnique({ where: { id } });
  }

  // Visible equipment for the Borrower request form, with whether it is occupied now.
  async listVisibleEquipment() {
    const items = await this.prisma.resource.findMany({
      where: { type: 'EQUIPMENT', visibility: 'VISIBLE' },
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        location: true,
        operationalStatus: true,
        equipmentRequests: ACTIVE_USE,
      },
    });
    const now = this.clock.now();
    return items.map(({ equipmentRequests, ...item }) => {
      const usage = usageAt(equipmentRequests, now);
      return { ...item, occupied: usage !== null, usage };
    });
  }

  // Rooms for the schedule; Borrowers never discover hidden rooms (FR-02-06).
  listRooms(staff: boolean) {
    return this.prisma.resource.findMany({
      where: { type: 'ROOM', ...(staff ? {} : { visibility: 'VISIBLE' }) },
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        location: true,
        capacity: true,
        operationalStatus: true,
        visibility: staff,
      },
    });
  }

  // S02 staff catalogue: every resource, Hidden included (BR-14).
  async listForStaff(query: ResourceQuery) {
    const page = requirePage(query.page);
    const search = typeof query.search === 'string' ? query.search.trim() : '';
    const where: Prisma.ResourceWhereInput = {
      type: oneOf(query.type, ['EQUIPMENT', 'ROOM'], 'type'),
      visibility: oneOf(query.visibility, ['VISIBLE', 'HIDDEN'], 'visibility'),
      operationalStatus: oneOf(
        query.status,
        ['IN_SERVICE', 'OUT_OF_SERVICE'],
        'status',
      ),
      ...(search && {
        OR: [
          { code: { contains: search, mode: 'insensitive' } },
          { name: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };
    const [items, total] = await Promise.all([
      this.prisma.resource.findMany({
        where,
        orderBy: { code: 'asc' },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: { equipmentRequests: ACTIVE_USE },
      }),
      this.prisma.resource.count({ where }),
    ]);
    const now = this.clock.now();
    return {
      items: items.map(({ equipmentRequests, ...item }) => ({
        ...item,
        usage: usageAt(equipmentRequests, now),
      })),
      page,
      pageSize: PAGE_SIZE,
      total,
    };
  }

  // New resources start Hidden and Out of service until staff confirm
  // readiness (BR-13, FR-02-12).
  async create(input: ResourceInput, actor: Principal) {
    const code = requireCode(input.code);
    const type = requireType(input.type);
    const fields = requireDescriptive(input, type);
    return this.run(async (tx) => {
      const resource = await tx.resource.create({
        data: {
          code,
          type,
          ...fields,
          visibility: 'HIDDEN',
          operationalStatus: 'OUT_OF_SERVICE',
          outOfServiceReason: NEW_RESOURCE_REASON,
        },
      });
      await this.history.append(tx, {
        eventType: 'RESOURCE_CREATED',
        actor,
        targetType: 'RESOURCE',
        targetId: resource.id,
        resourceId: resource.id,
        toState: 'HIDDEN',
        details: { code, type, ...fields },
        occurredAt: this.clock.now(),
      });
      return resource;
    });
  }

  // Code and type never change (BR-12). Location and capacity stay fixed while
  // requests or bookings depend on them (BR-15).
  async update(id: string, input: ResourceInput, actor: Principal) {
    const expectedVersion = requireVersion(input.expectedVersion);
    return this.run(async (tx) => {
      const current = await this.lockForEdit(id, expectedVersion, tx);
      if (
        (input.code !== undefined && input.code !== current.code) ||
        (input.type !== undefined && input.type !== current.type)
      ) {
        throw new BadRequestException('Code and type cannot change.');
      }
      const next = requireDescriptive(input, current.type);
      const changed = (Object.keys(next) as (keyof typeof next)[]).filter(
        (key) => next[key] !== current[key],
      );
      if (
        (changed.includes('location') || changed.includes('capacity')) &&
        (await this.hasObligations(current, tx))
      ) {
        throw new ConflictException(
          current.type === 'ROOM'
            ? 'Location and capacity cannot change while the room has Pending requests or upcoming Approved bookings.'
            : 'Location cannot change while the item has Pending or Approved requests or is on loan.',
        );
      }
      if (changed.length === 0) return current;
      const resource = await tx.resource.update({
        where: { id },
        data: { ...next, version: { increment: 1 } },
      });
      await this.history.append(tx, {
        eventType: 'RESOURCE_UPDATED',
        actor,
        targetType: 'RESOURCE',
        targetId: id,
        resourceId: id,
        details: Object.fromEntries(
          changed.map((key) => [key, { from: current[key], to: next[key] }]),
        ),
        occurredAt: this.clock.now(),
      });
      return resource;
    });
  }

  // Visible / Hidden, independent of operational status and occupancy (FR-02-05).
  async setVisibility(
    id: string,
    input: { visibility?: unknown; note?: unknown; expectedVersion?: unknown },
    actor: Principal,
  ) {
    const visibility = oneOf(
      input.visibility,
      ['VISIBLE', 'HIDDEN'],
      'visibility',
    );
    if (!visibility) throw new BadRequestException('Choose Visible or Hidden.');
    const note = optionalNote(input.note);
    const expectedVersion = requireVersion(input.expectedVersion);
    return this.run(async (tx) => {
      const current = await this.lockForEdit(id, expectedVersion, tx);
      if (current.visibility === visibility) {
        throw new ConflictException(
          `This resource is already ${visibility.toLowerCase()}.`,
        );
      }
      const resource = await tx.resource.update({
        where: { id },
        data: { visibility, version: { increment: 1 } },
      });
      await this.history.append(tx, {
        eventType: 'VISIBILITY_CHANGED',
        actor,
        targetType: 'RESOURCE',
        targetId: id,
        resourceId: id,
        fromState: current.visibility,
        toState: visibility,
        reason: note,
        occurredAt: this.clock.now(),
      });
      return resource;
    });
  }

  // Out of service needs a reason; In service takes an optional note and clears
  // the current reason, which stays in history (BR-16, FR-02-07).
  async setStatus(
    id: string,
    input: { status?: unknown; reason?: unknown; expectedVersion?: unknown },
    actor: Principal,
  ) {
    const status = oneOf(
      input.status,
      ['IN_SERVICE', 'OUT_OF_SERVICE'],
      'status',
    );
    if (!status) {
      throw new BadRequestException('Choose In service or Out of service.');
    }
    const reason =
      status === 'OUT_OF_SERVICE'
        ? requireText(input.reason, 'Reason')
        : optionalNote(input.reason);
    const expectedVersion = requireVersion(input.expectedVersion);
    return this.run(async (tx) => {
      const current = await this.lockForEdit(id, expectedVersion, tx);
      if (current.operationalStatus === status) {
        throw new ConflictException(
          `This resource is already ${status === 'IN_SERVICE' ? 'in service' : 'out of service'}.`,
        );
      }
      const resource = await tx.resource.update({
        where: { id },
        data: {
          operationalStatus: status,
          outOfServiceReason: status === 'OUT_OF_SERVICE' ? reason : null,
          version: { increment: 1 },
        },
      });
      await this.history.append(tx, {
        eventType: 'OPERATIONAL_STATUS_CHANGED',
        actor,
        targetType: 'RESOURCE',
        targetId: id,
        resourceId: id,
        fromState: current.operationalStatus,
        toState: status,
        reason,
        occurredAt: this.clock.now(),
      });
      return resource;
    });
  }

  // Locks the row and rejects a save made from an outdated screen (BR-17).
  private async lockForEdit(id: string, expectedVersion: number, tx: Tx) {
    const current = await this.lock(id, tx);
    if (!current) throw new NotFoundException();
    if (current.version !== expectedVersion) {
      throw new ConflictException(STALE_RESOURCE);
    }
    return current;
  }

  // Current effective states, expiry included, at save time (BR-15).
  private async hasObligations(resource: Resource, tx: Tx) {
    const now = this.clock.now();
    if (resource.type === 'ROOM') {
      const booking = await tx.roomBooking.findFirst({
        where: {
          resourceId: resource.id,
          OR: [
            { status: 'PENDING' },
            { status: 'APPROVED', endAt: { gt: now } },
          ],
        },
        select: { id: true },
      });
      return booking !== null;
    }
    const requests = await tx.equipmentRequest.findMany({
      where: {
        resourceId: resource.id,
        status: { in: ['PENDING', 'APPROVED', 'ON_LOAN'] },
      },
      select: { status: true, confirmedPickupAt: true, returnDueAt: true },
    });
    return requests.some(
      (r) =>
        r.status !== 'APPROVED' ||
        expiryAt(r.confirmedPickupAt!, r.returnDueAt) > now,
    );
  }

  private async run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(work);
    } catch (error) {
      if (
        (error as { code?: string }).code === 'P2002' ||
        /uq_resources_code_ci/.test(String(error))
      ) {
        throw new ConflictException(CODE_TAKEN);
      }
      throw error;
    }
  }
}
