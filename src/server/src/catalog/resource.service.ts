import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import type { Tx } from '../common/tx.js';

// Part of CMP-03 needed by equipment loans. Catalog management (WBS 5.2.1) adds the rest.
@Injectable()
export class ResourceService {
  constructor(private readonly prisma: PrismaService) {}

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
        equipmentRequests: {
          where: { status: { in: ['APPROVED', 'ON_LOAN'] } },
          select: { status: true },
        },
      },
    });
    return items.map(({ equipmentRequests, ...item }) => ({
      ...item,
      occupied: equipmentRequests.length > 0,
    }));
  }
}
