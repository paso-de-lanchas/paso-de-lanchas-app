import type { FareCategory, VesselKind } from "@/domain/fares/fare";

export interface TicketOfficeFareView {
  id: string;
  category: FareCategory;
  vehicleTypeId: number | null;
  vehicleTypeName: string | null;
  amountCents: number;
}

export interface TicketOfficeDepartureView {
  id: string;
  vesselName: string;
  vesselKind: VesselKind;
  destinationDockName: string;
  passengerCapacity: number;
  occupiedSeats: number;
  maxTicketsPerSale: number;
  fares: TicketOfficeFareView[];
}

export interface CancellableBoardingView {
  id: string;
  seatNumber: number;
  ticketCode: string | null;
  passengerName: string | null;
  createdAt: string;
  fareCategory: FareCategory;
  amountCents: number;
  departureStatus: string;
  vesselName: string;
  vesselKind: VesselKind;
  destinationDockName: string;
  paymentMethod: "BALANCE" | "CASH";
}

export interface TicketOfficeQueries {
  findTicketOfficeDeparture(
    dockId: string,
    at: Date,
    vesselKind?: VesselKind,
  ): Promise<TicketOfficeDepartureView | null>;
  listCancellableBoardings(
    dockId: string,
    vesselKind?: VesselKind,
  ): Promise<CancellableBoardingView[]>;
}
