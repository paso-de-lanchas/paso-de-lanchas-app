import type { PrismaClient } from "@/generated/prisma/client";
import type { LocationRow, LocationStore } from "@/application/trips/ports";

export class PrismaLocationStore implements LocationStore {
  constructor(private readonly prisma: PrismaClient) {}

  countPoints(departureId: string): Promise<number> {
    return this.prisma.tripLocation.count({ where: { departureId } });
  }

  async insertPoints(departureId: string, points: LocationRow[]): Promise<number> {
    const result = await this.prisma.tripLocation.createMany({
      data: points.map((p) => ({
        departureId,
        latitude: p.latitude,
        longitude: p.longitude,
        accuracyM: p.accuracyM,
        speedKmh: p.speedKmh,
        heading: p.heading,
        recordedAt: p.recordedAt,
      })),
    });
    return result.count;
  }
}
