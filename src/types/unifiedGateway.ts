export type UnifiedTicketCategory = 'metro' | 'ondc-qr' | 'railways' | 'rrts';
export type UnifiedTicketStatus = 'CONFIRMED' | 'CANCELLED';
export type UnifiedProviderMode = 'live-partner' | 'beckn-sandbox';

export interface UnifiedIssuedTicket {
  id: string;
  orderId: string;
  category: UnifiedTicketCategory;
  status: UnifiedTicketStatus;
  providerMode: UnifiedProviderMode;
  cityId: string;
  systemName: string;
  origin: string;
  destination: string;
  passengers: number;
  passengerName: string;
  fareBreakdown: {
    baseFareInr: number;
    taxesAndChargesInr: number;
    discountInr: number;
    totalInr: number;
  };
  paymentMethod: string;
  qrPayload: string;
  qrToken: string;
  qrExpiresAtIst: string;
  issuedAtIst: string;
  issuedAtIso: string;
  pnrNumber?: string;
  trainNumber?: string;
  trainName?: string;
  coachClass?: string;
  travelDate?: string;
  coachBerth?: string;
  chartStatus?: string;
  refundAmountInr?: number;
  cancelledAtIso?: string;
}

export interface OndcQuoteResponse {
  transactionId: string;
  providerMode: UnifiedProviderMode;
  cityId: string;
  systemName: string;
  passengers: number;
  fareBreakdown: {
    baseFareInr: number;
    taxesAndChargesInr: number;
    discountInr: number;
    totalInr: number;
  };
  quoteExpiresAtIst: string;
}

export interface RailAvailabilityClass {
  className: string;
  availabilityStatus: string;
  seatsAvailable: number;
  confirmProbabilityPct: number;
  fareBreakdown: {
    baseFareInr: number;
    reservationChargeInr: number;
    superfastChargeInr: number;
    gstInr: number;
    taxesAndChargesInr: number;
    discountInr: number;
    totalInr: number;
  };
}

export interface RailAvailabilityResponse {
  providerMode: UnifiedProviderMode;
  generatedAtIst?: string;
  trainNumber: string;
  trainName: string;
  fromStation?: string;
  toStation?: string;
  travelDate: string;
  classes: RailAvailabilityClass[];
}

export interface PnrLookupResponse {
  found: boolean;
  source: 'in-app-booking' | 'live-partner-api' | 'unconfigured-external-pnr';
  providerMode: UnifiedProviderMode;
  generatedAtIst: string;
  pnrNumber: string;
  ticketId?: string;
  bookingStatus?: UnifiedTicketStatus;
  trainNumber?: string;
  trainName?: string;
  origin?: string;
  destination?: string;
  travelDate?: string;
  coachClass?: string;
  passengerName?: string;
  passengers?: number;
  currentStatus?: string;
  chartStatus?: string;
  totalFareInr?: number;
  boardingPlatform?: string;
  message?: string;
  sampleBookedPnr?: string;
}

export interface GatewayProviderStatus {
  id: string;
  name: string;
  mode: UnifiedProviderMode;
  statusLabel: string;
  capabilities: string[];
  envVarsRequiredForLive: string[];
}

export interface GatewayStatusResponse {
  generatedAtIst: string;
  activeTicketsCount: number;
  providers: GatewayProviderStatus[];
}

export const TICKETS_UPDATED_EVENT = 'transitgo:tickets-updated';

export function hashQrSeed(input: string): number {
  let acc = 19;
  for (let i = 0; i < input.length; i++) {
    acc = (acc * 31 + input.charCodeAt(i)) % 997;
  }
  return acc;
}

export function getTomorrowIsoDate(): string {
  return new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
}
