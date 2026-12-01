import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/infrastructure/db/prisma";
import type {
  AssignableVessel,
  DriverAccount,
  DriverAssignmentRecord,
  DriverRepository,
  DriverSummary,
  DriverUpdateData,
  VesselRecord,
} from "@/application/drivers/ports";
import type { DriverAssignment } from "@/domain/drivers/driver-assignment";

function toAssignmentRecord(record: {
  id: string;
  driverId: string;
  vesselId: string;
  assignedAt: Date;
  unassignedAt: Date | null;
}): DriverAssignmentRecord {
  return {
    id: record.id,
    driverId: record.driverId,
    vesselId: record.vesselId,
    assignedAt: record.assignedAt,
    unassignedAt: record.unassignedAt,
  };
}

/** Cliente de Prisma o transacción: dentro de `$transaction` se pasa `tx` para que el cambio y la bitácora sean atómicos. */
type Db = PrismaClient | Prisma.TransactionClient;

export class PrismaDriverRepository implements DriverRepository {
  constructor(private readonly db: Db = prisma) {}

  async findDriverById(driverId: string): Promise<DriverAccount | null> {
    return this.db.user.findUnique({
      where: { id: driverId },
      select: {
        id: true,
        role: true,
        status: true,
        deletedAt: true,
      },
    });
  }

  async findVesselById(vesselId: string): Promise<VesselRecord | null> {
    return this.db.vessel.findUnique({
      where: { id: vesselId },
      select: { id: true, status: true },
    });
  }

  async findActiveAssignment(
    driverId: string,
    vesselId: string,
  ): Promise<DriverAssignmentRecord | null> {
    const assignment = await this.db.vesselDriver.findFirst({
      where: {
        driverId,
        vesselId,
        unassignedAt: null,
      },
    });

    return assignment ? toAssignmentRecord(assignment) : null;
  }

  async createAssignment(assignment: DriverAssignment): Promise<DriverAssignmentRecord> {
    const created = await this.db.vesselDriver.create({
      data: {
        driverId: assignment.driverId,
        vesselId: assignment.vesselId,
        assignedAt: assignment.assignedAt,
        unassignedAt: assignment.unassignedAt,
      },
    });

    return toAssignmentRecord(created);
  }

  async findAssignmentById(assignmentId: string): Promise<DriverAssignmentRecord | null> {
    const assignment = await this.db.vesselDriver.findUnique({
      where: { id: assignmentId },
    });

    return assignment ? toAssignmentRecord(assignment) : null;
  }

  async updateUnassignedAt(
    assignmentId: string,
    unassignedAt: Date,
    driverId?: string,
  ): Promise<DriverAssignmentRecord | null> {
    const result = await this.db.vesselDriver.updateMany({
      where: {
        id: assignmentId,
        unassignedAt: null,
        ...(driverId ? { driverId } : {}),
      },
      data: { unassignedAt },
    });

    if (result.count === 0) {
      return null;
    }

    const updated = await this.db.vesselDriver.findUnique({
      where: { id: assignmentId },
    });

    return updated ? toAssignmentRecord(updated) : null;
  }

  async listByVessel(vesselId: string): Promise<DriverAssignmentRecord[]> {
    const assignments = await this.db.vesselDriver.findMany({
      where: { vesselId },
      orderBy: { assignedAt: "desc" },
    });

    return assignments.map(toAssignmentRecord);
  }

  private async hydrateDrivers(
    users: Array<{
      id: string;
      email: string;
      fullName: string;
      phone: string | null;
      photoUrl: string | null;
      status: string;
    }>,
  ): Promise<DriverSummary[]> {
    if (users.length === 0) return [];

    const driverIds = users.map((u) => u.id);
    const [assignments, vessels] = await Promise.all([
      this.db.vesselDriver.findMany({
        where: { driverId: { in: driverIds } },
        orderBy: { assignedAt: "desc" },
      }),
      this.db.vessel.findMany({
        select: { id: true, code: true, name: true },
      }),
    ]);

    const vesselMap = new Map(vessels.map((v) => [v.id, v]));
    const byDriver = new Map<string, DriverSummary["assignmentHistory"]>();

    for (const a of assignments) {
      const vessel = vesselMap.get(a.vesselId);
      const list = byDriver.get(a.driverId) ?? [];
      list.push({
        id: a.id,
        vesselId: a.vesselId,
        vesselCode: vessel?.code ?? "EMB",
        vesselName: vessel?.name ?? "EmbarcaciÃ³n",
        assignedAt: a.assignedAt,
        unassignedAt: a.unassignedAt,
      });
      byDriver.set(a.driverId, list);
    }

    return users.map((row) => {
      const history = byDriver.get(row.id) ?? [];
      const activeAssignments = history
        .filter((item) => item.unassignedAt === null)
        .map((item) => ({
          id: item.id,
          vesselId: item.vesselId,
          vesselCode: item.vesselCode,
          vesselName: item.vesselName,
          assignedAt: item.assignedAt,
        }));

      return {
        id: row.id,
        email: row.email,
        fullName: row.fullName,
        phone: row.phone,
        photoUrl: row.photoUrl,
        status: row.status,
        activeAssignments,
        assignmentHistory: history,
      };
    });
  }

  async listDrivers(search?: string): Promise<DriverSummary[]> {
    const trimmed = search?.trim();
    const rows = await this.db.user.findMany({
      where: {
        role: "DRIVER",
        deletedAt: null,
        ...(trimmed
          ? {
              OR: [
                { fullName: { contains: trimmed, mode: "insensitive" } },
                { email: { contains: trimmed, mode: "insensitive" } },
                { phone: { contains: trimmed, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        photoUrl: true,
        status: true,
      },
    });

    return this.hydrateDrivers(rows);
  }

  async getDriverById(driverId: string): Promise<DriverSummary | null> {
    const row = await this.db.user.findFirst({
      where: {
        id: driverId,
        role: "DRIVER",
        deletedAt: null,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        photoUrl: true,
        status: true,
      },
    });

    if (!row) return null;
    const [summary] = await this.hydrateDrivers([row]);
    return summary ?? null;
  }

  async updateDriverProfile(driverId: string, data: DriverUpdateData): Promise<DriverSummary> {
    const updated = await this.db.user.update({
      where: { id: driverId },
      data: {
        fullName: data.fullName,
        photoUrl: data.photoUrl,
        phone: data.phone,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        photoUrl: true,
        status: true,
      },
    });

    const [summary] = await this.hydrateDrivers([updated]);
    return summary;
  }

  async listAssignableVessels(): Promise<AssignableVessel[]> {
    return this.db.vessel.findMany({
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        kind: true,
        status: true,
      },
    });
  }
}
