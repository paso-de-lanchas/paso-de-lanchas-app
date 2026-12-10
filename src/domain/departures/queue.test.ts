import { describe, expect, it } from "vitest";
import { DomainError } from "@/domain/shared/domain-error";
import { filterQueueByKind, pickNextInQueue, reorderQueue } from "./queue";

describe("queue domain helpers", () => {
  const confirmedAt = new Date("2026-12-06T14:00:00Z");

  it("reordena posiciones consecutivas desde 1 según orden explícito", () => {
    const result = reorderQueue(
      [
        { id: "d-1", queuePosition: 1, vesselKind: "BOAT", arrivalConfirmedAt: confirmedAt },
        { id: "d-2", queuePosition: 2, vesselKind: "BOAT", arrivalConfirmedAt: confirmedAt },
        { id: "d-3", queuePosition: 3, vesselKind: "BOAT", arrivalConfirmedAt: confirmedAt },
      ],
      ["d-3", "d-1", "d-2"],
    );

    expect(result).toEqual([
      { id: "d-3", queuePosition: 1 },
      { id: "d-1", queuePosition: 2 },
      { id: "d-2", queuePosition: 3 },
    ]);
  });

  it("normaliza posiciones consecutivas cuando no se pasa orden explícito", () => {
    const result = reorderQueue([
      { id: "d-2", queuePosition: 5, vesselKind: "BOAT", arrivalConfirmedAt: confirmedAt },
      { id: "d-1", queuePosition: 2, vesselKind: "BOAT", arrivalConfirmedAt: confirmedAt },
    ]);

    expect(result).toEqual([
      { id: "d-1", queuePosition: 1 },
      { id: "d-2", queuePosition: 2 },
    ]);
  });

  it("lanza DomainError si el orden explícito es inválido", () => {
    expect(() =>
      reorderQueue(
        [
          { id: "d-1", queuePosition: 1 },
          { id: "d-2", queuePosition: 2 },
        ],
        ["d-1", "d-1"],
      ),
    ).toThrow(DomainError);
  });

  it("elige la siguiente salida confirmada con menor queuePosition e ignora no confirmadas", () => {
    const next = pickNextInQueue([
      { id: "d-unconfirmed", queuePosition: 1, vesselKind: "BOAT", arrivalConfirmedAt: null },
      { id: "d-2", queuePosition: 3, vesselKind: "BOAT", arrivalConfirmedAt: confirmedAt },
      { id: "d-1", queuePosition: 2, vesselKind: "BOAT", arrivalConfirmedAt: confirmedAt },
      { id: "d-4", queuePosition: null, vesselKind: "BOAT", arrivalConfirmedAt: confirmedAt },
    ]);

    expect(next?.id).toBe("d-1");
  });

  it("devuelve null cuando todas las salidas en fila están sin confirmar llegada", () => {
    const next = pickNextInQueue([
      { id: "d-1", queuePosition: 1, vesselKind: "BOAT", arrivalConfirmedAt: null },
      { id: "d-2", queuePosition: 2, vesselKind: "BOAT", arrivalConfirmedAt: undefined },
    ]);

    expect(next).toBeNull();
  });

  it("filtra y selecciona por tipo de embarcación sin mezclar lanchas y transbordadores", () => {
    const items = [
      { id: "b-1", queuePosition: 1, vesselKind: "BOAT" as const, arrivalConfirmedAt: confirmedAt },
      {
        id: "f-1",
        queuePosition: 1,
        vesselKind: "FERRY" as const,
        arrivalConfirmedAt: confirmedAt,
      },
      { id: "b-2", queuePosition: 2, vesselKind: "BOAT" as const, arrivalConfirmedAt: confirmedAt },
    ];

    expect(filterQueueByKind(items, "BOAT").map((i) => i.id)).toEqual(["b-1", "b-2"]);
    expect(filterQueueByKind(items, "FERRY").map((i) => i.id)).toEqual(["f-1"]);
    expect(pickNextInQueue(items, "FERRY")?.id).toBe("f-1");
    expect(pickNextInQueue(items, "BOAT")?.id).toBe("b-1");
  });
});
