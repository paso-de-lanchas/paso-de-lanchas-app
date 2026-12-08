export interface EtaEstimate {
  minutesRemaining: number | null;
  estimatedAt: Date | null;
  label: string;
}

export function formatMinutesLabel(minutes: number): string {
  if (minutes <= 0) {
    return "Por salir";
  }
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes === 0 ? `${hours} h` : `${hours} h ${remainingMinutes} min`;
}

/**
 * Estima la salida de una embarcación en abordaje según el ritmo real de pasajeros:
 * ritmo = abordados / minutos abordando. Si aún no hay ritmo medible, devuelve "Calculando…".
 */
export function estimateDeparture(
  capacity: number,
  occupied: number,
  boardingStartedAt: Date | null,
  now: Date,
): EtaEstimate {
  if (capacity > 0 && occupied >= capacity) {
    return {
      minutesRemaining: 0,
      estimatedAt: now,
      label: "Por salir",
    };
  }

  if (!boardingStartedAt || occupied <= 0 || capacity <= 0) {
    return {
      minutesRemaining: null,
      estimatedAt: null,
      label: "Calculando…",
    };
  }

  const elapsedMinutes = (now.getTime() - boardingStartedAt.getTime()) / 60_000;
  if (elapsedMinutes <= 0) {
    return {
      minutesRemaining: null,
      estimatedAt: null,
      label: "Calculando…",
    };
  }

  const boardingRatePerMinute = occupied / elapsedMinutes;
  const remainingSeats = capacity - occupied;
  const minutesRemaining = Math.max(1, Math.ceil(remainingSeats / boardingRatePerMinute));
  const estimatedAt = new Date(now.getTime() + minutesRemaining * 60_000);

  return {
    minutesRemaining,
    estimatedAt,
    label: formatMinutesLabel(minutesRemaining),
  };
}

/**
 * Estima la llegada de una embarcación en tránsito a partir de su hora de zarpe
 * y la duración típica del cruce (`crossing_minutes`).
 */
export function estimateArrival(
  departedAt: Date | null,
  crossingMinutes: number,
  now: Date,
): EtaEstimate {
  if (!departedAt || crossingMinutes <= 0) {
    return {
      minutesRemaining: null,
      estimatedAt: null,
      label: "Calculando…",
    };
  }

  const estimatedAt = new Date(departedAt.getTime() + crossingMinutes * 60_000);
  const remainingMs = estimatedAt.getTime() - now.getTime();

  if (remainingMs <= 0) {
    return {
      minutesRemaining: 0,
      estimatedAt,
      label: "Por llegar",
    };
  }

  const minutesRemaining = Math.max(1, Math.ceil(remainingMs / 60_000));
  return {
    minutesRemaining,
    estimatedAt,
    label: formatMinutesLabel(minutesRemaining),
  };
}

export interface QueueBoardingInput {
  capacity: number;
  occupied: number;
  boardingStartedAt: Date | null;
}

export interface QueuedVesselInput {
  capacity: number;
  arrivalConfirmed: boolean;
}

export interface QueueDepartureEstimate {
  minutesRemaining: number | null;
  estimatedAt: Date | null;
  label: string;
}

export interface EstimateQueueDeparturesInput {
  boarding: QueueBoardingInput | null;
  queued: readonly QueuedVesselInput[];
  now: Date;
  fallbackBoardingMinutes: number;
}

/**
 * Estima la salida de cada embarcación en fila de un mismo muelle y tipo.
 * - Si la embarcación que aborda ahora tiene ritmo medible (ocupados / minutos abordando),
 *   cada unidad en fila tarda `ceil(capacidad / ritmo)` minutos; si no, tarda `fallbackBoardingMinutes`.
 * - La 1.ª confirmada en fila suma su llenado al tiempo restante de la actual (o empieza ahora si no hay abordaje).
 * - Las embarcaciones sin llegada confirmada se devuelven con "Por confirmar llegada" y sin hora.
 */
export function estimateQueueDepartures(
  input: EstimateQueueDeparturesInput,
): QueueDepartureEstimate[] {
  const { boarding, queued, now } = input;
  const fallbackMinutes =
    Number.isFinite(input.fallbackBoardingMinutes) && input.fallbackBoardingMinutes > 0
      ? Math.max(1, Math.round(input.fallbackBoardingMinutes))
      : 20;

  let measuredRatePerMinute: number | null = null;
  let accumulatedMinutes = 0;

  if (boarding) {
    const boardingEta = estimateDeparture(
      boarding.capacity,
      boarding.occupied,
      boarding.boardingStartedAt,
      now,
    );

    if (boarding.boardingStartedAt && boarding.occupied > 0 && boarding.capacity > 0) {
      const elapsedMinutes = (now.getTime() - boarding.boardingStartedAt.getTime()) / 60_000;
      if (elapsedMinutes > 0) {
        measuredRatePerMinute = boarding.occupied / elapsedMinutes;
      }
    }

    accumulatedMinutes =
      boardingEta.minutesRemaining !== null ? boardingEta.minutesRemaining : fallbackMinutes;
  }

  return queued.map((item) => {
    if (!item.arrivalConfirmed) {
      return {
        minutesRemaining: null,
        estimatedAt: null,
        label: "Por confirmar llegada",
      };
    }

    const fillMinutes =
      measuredRatePerMinute !== null && item.capacity > 0
        ? Math.max(1, Math.ceil(item.capacity / measuredRatePerMinute))
        : fallbackMinutes;

    accumulatedMinutes += fillMinutes;
    const estimatedAt = new Date(now.getTime() + accumulatedMinutes * 60_000);

    return {
      minutesRemaining: accumulatedMinutes,
      estimatedAt,
      label: `≈ ${formatMinutesLabel(accumulatedMinutes)}`,
    };
  });
}

/** Formatea una hora almacenada como TIME(0) en UTC (ej. 1970-01-01T06:00:00Z -> "06:00"). */
export function formatUtcTime(time: Date): string {
  const hours = String(time.getUTCHours()).padStart(2, "0");
  const minutes = String(time.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}
