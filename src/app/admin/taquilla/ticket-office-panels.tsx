"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";

import type {
  CancellableBoardingView,
  TicketOfficeDepartureView,
} from "@/application/boarding/ticket-office-queries";

import { CancellableBoardings } from "./cancellable-boardings";
import { TicketSalePanel } from "./ticket-sale-panel";

import type { VesselKind } from "@/domain/fares/fare";

export function TicketOfficePanels({
  vesselKind,
  departure,
  boardings,
}: {
  vesselKind: VesselKind;
  departure: TicketOfficeDepartureView | null;
  boardings: CancellableBoardingView[];
}) {
  const router = useRouter();
  const [cancelledBoardingIds, setCancelledBoardingIds] = useState<string[]>([]);
  const [cancellationMessage, setCancellationMessage] = useState<string | null>(null);

  const handleBoardingCancelled = useCallback(
    (boardingId: string, message: string) => {
      setCancelledBoardingIds((current) =>
        current.includes(boardingId) ? current : [...current, boardingId],
      );
      setCancellationMessage(message);
      router.refresh();
    },
    [router],
  );

  const activeBoardings = boardings.filter(
    (boarding) => !cancelledBoardingIds.includes(boarding.id),
  );

  return (
    <>
      <TicketSalePanel
        vesselKind={vesselKind}
        departure={departure}
        cancelledBoardingIds={cancelledBoardingIds}
      />
      <CancellableBoardings
        items={activeBoardings}
        cancellationMessage={cancellationMessage}
        onBoardingCancelled={handleBoardingCancelled}
      />
    </>
  );
}
