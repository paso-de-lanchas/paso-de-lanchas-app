import { z } from "zod";

export const MAX_POINTS_PER_REQUEST = 50;

export const locationPointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(99999).optional(),
  speedKmh: z.number().min(0).max(9999).optional(),
  heading: z.number().min(0).max(360).optional(),
  /** Momento en que el celular tomó el punto (ms desde 1970). */
  recordedAt: z.number().int().positive(),
});

export const recordLocationInputSchema = z.object({
  departureId: z.uuid(),
  points: z.array(locationPointSchema).min(1).max(MAX_POINTS_PER_REQUEST),
});

export type LocationPoint = z.infer<typeof locationPointSchema>;
export type RecordLocationInput = z.infer<typeof recordLocationInputSchema>;
