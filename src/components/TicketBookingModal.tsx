import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Ticket,
  Train,
  X,
} from 'lucide-react';
import { useTransitData } from '../context/TransitDataContext';
import {
  RAILWAY_CATEGORY_ORDER,
  filterIndianRailways,
} from '../data/indianRailwaysCatalog';
import { IndianRailwayCorridor, SystemTicketingProfile } from '../types/transit';
import {
  OndcQuoteResponse,
  RailAvailabilityResponse,
  TICKETS_UPDATED_EVENT,
  UnifiedIssuedTicket,
  getTomorrowIsoDate,
  hashQrSeed,
} from '../types/unifiedGateway';

interface TicketBookingModalProps {
  isOpen: boolean;
  initialCityId?: string | null;
  initialSystemId?: string | null;
  onClose: () => void;
}

const InlineTicketQr: React.FC<{ payload: string }> = ({ payload }) => {
  const seed = hashQrSeed(payload);
  const cells: { x: number; y: number }[] = [];
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const inFinder =
        (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
      if (inFinder) continue;
      if ((r * 17 + c * 31 + seed * 13) % 7 < 3) {
        cells.push({ x: c * 8 + 8, y: r * 8 + 8 });
      }
    }
  }
  return (
    <svg
      viewBox="0 0 104 104"
      className="w-24 h-24 rounded-md bg-white border border-[#E2E0DA] p-1.5 shrink-0"
      aria-label="Issued Ticket QR Code"
    >
      <rect x="6" y="6" width="24" height="24" rx="3" fill="#141821" />
      <rect x="10" y="10" width="16" height="16" rx="1.5" fill="#FFFFFF" />
      <rect x="14" y="14" width="8" height="8" rx="1" fill="#141821" />

      <rect x="74" y="6" width="24" height="24" rx="3" fill="#141821" />
      <rect x="78" y="10" width="16" height="16" rx="1.5" fill="#FFFFFF" />
      <rect x="82" y="14" width="8" height="8" rx="1" fill="#141821" />

      <rect x="6" y="74" width="24" height="24" rx="3" fill="#141821" />
      <rect x="10" y="78" width="16" height="16" rx="1.5" fill="#FFFFFF" />
      <rect x="14" y="82" width="8" height="8" rx="1" fill="#141821" />

      {cells.map((pt, i) => (
        <rect
          key={i}
          x={pt.x}
          y={pt.y}
          width="6"
          height="6"
          rx="1"
          fill="#141821"
        />
      ))}
    </svg>
  );
};

export const TicketBookingModal: React.FC<TicketBookingModalProps> = ({
  isOpen,
  initialCityId,
  initialSystemId,
  onClose,
}) => {
  const { cities, ticketingProfiles, indianRailways } = useTransitData();
  const [bookingTab, setBookingTab] = useState<'urban' | 'ondc' | 'railways'>('urban');
  const [selectedCityId, setSelectedCityId] = useState<string>(initialCityId || 'delhi');
  const [selectedSystemId, setSelectedSystemId] = useState<string>(
    initialSystemId || 'sys-delhi-metro'
  );
  const [selectedSlabIdx, setSelectedSlabIdx] = useState<number>(1);
  const [passengerCount, setPassengerCount] = useState<number>(1);
  const [passengerName, setPassengerName] = useState<string>('Alex');
  const [paymentMode, setPaymentMode] = useState<'smartcard' | 'qr' | 'ac'>('smartcard');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Railways selection & live seat availability state
  const [selectedTrainId, setSelectedTrainId] = useState<string>(indianRailways[0]?.id || '');
  const [selectedClassIdx, setSelectedClassIdx] = useState<number>(0);
  const [railQuery, setRailQuery] = useState<string>('');
  const [railCategory, setRailCategory] = useState<string>('ALL');
  const [travelDate, setTravelDate] = useState<string>(getTomorrowIsoDate);
  const [railAvail, setRailAvail] = useState<RailAvailabilityResponse | null>(null);
  const [availLoading, setAvailLoading] = useState<boolean>(false);
  const [availError, setAvailError] = useState<string | null>(null);

  // ONDC Beckn quote state
  const [ondcQuote, setOndcQuote] = useState<OndcQuoteResponse | null>(null);
  const [quoteBusy, setQuoteBusy] = useState<boolean>(false);

  // Unified in-app booking confirmation state
  const [bookingBusy, setBookingBusy] = useState<boolean>(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [issuedTicket, setIssuedTicket] = useState<UnifiedIssuedTicket | null>(null);
  const [issuedMessage, setIssuedMessage] = useState<string | null>(null);
  const [ticketActionBusy, setTicketActionBusy] = useState<boolean>(false);

  useEffect(() => {
    if (initialCityId) setSelectedCityId(initialCityId);
    if (initialSystemId) {
      setSelectedSystemId(initialSystemId);
      const match = ticketingProfiles.find((t) => t.systemId === initialSystemId);
      if (match) setSelectedCityId(match.cityId);
    }
  }, [initialCityId, initialSystemId, ticketingProfiles]);

  const cityProfiles = useMemo(
    () => ticketingProfiles.filter((t) => t.cityId === selectedCityId),
    [ticketingProfiles, selectedCityId]
  );

  const activeProfile: SystemTicketingProfile = useMemo(() => {
    return (
      cityProfiles.find((p) => p.systemId === selectedSystemId) ||
      cityProfiles[0] ||
      ticketingProfiles[0]
    );
  }, [cityProfiles, selectedSystemId, ticketingProfiles]);

  useEffect(() => {
    setSelectedSlabIdx(0);
    setPaymentMode('smartcard');
    setOndcQuote(null);
  }, [activeProfile.systemId]);

  const activeSlab =
    activeProfile.fareSlabs[Math.min(selectedSlabIdx, activeProfile.fareSlabs.length - 1)];

  const unitFare = useMemo(() => {
    if (!activeSlab) return activeProfile.minFareInr;
    if (paymentMode === 'ac' && activeSlab.acOrPremiumInr) return activeSlab.acOrPremiumInr;
    if (paymentMode === 'smartcard') return activeSlab.smartCardOrNcmcInr;
    return activeSlab.standardInr;
  }, [activeSlab, activeProfile.minFareInr, paymentMode]);

  const totalFare = unitFare * passengerCount;

  const filteredRailTrains = useMemo(
    () =>
      filterIndianRailways(indianRailways, {
        query: railQuery,
        category: railCategory,
      }),
    [indianRailways, railQuery, railCategory]
  );

  const railCategories = useMemo(
    () =>
      RAILWAY_CATEGORY_ORDER.filter((cat) =>
        indianRailways.some((t) => t.trainType === cat)
      ),
    [indianRailways]
  );

  const activeTrain: IndianRailwayCorridor = useMemo(
    () => indianRailways.find((t) => t.id === selectedTrainId) || indianRailways[0],
    [indianRailways, selectedTrainId]
  );

  const activeTrainClass =
    activeTrain.faresInr[Math.min(selectedClassIdx, activeTrain.faresInr.length - 1)];

  // Auto-load Indian Railways seat availability when Railways tab is active
  useEffect(() => {
    if (!isOpen || bookingTab !== 'railways' || !activeTrain) return;
    let cancelled = false;
    const loadAvailability = async () => {
      setAvailLoading(true);
      setAvailError(null);
      try {
        const res = await fetch(
          `/api/unified/railways/availability?trainNumber=${encodeURIComponent(
            activeTrain.trainNumber
          )}&date=${encodeURIComponent(travelDate)}`
        );
        const body = (await res.json()) as RailAvailabilityResponse & { error?: string };
        if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
        if (!cancelled) setRailAvail(body);
      } catch (err) {
        if (!cancelled) {
          setAvailError(
            err instanceof Error ? err.message : 'Unable to check seat availability.'
          );
        }
      } finally {
        if (!cancelled) setAvailLoading(false);
      }
    };
    loadAvailability();
    return () => {
      cancelled = true;
    };
  }, [isOpen, bookingTab, activeTrain, travelDate]);

  if (!isOpen) return null;

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleFetchOndcQuote = async () => {
    setQuoteBusy(true);
    setBookingError(null);
    try {
      const res = await fetch('/api/unified/ondc/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cityId: activeProfile.cityId,
          systemName: activeProfile.systemName,
          unitFareInr: activeSlab?.standardInr ?? unitFare,
          passengers: passengerCount,
          paymentMode,
        }),
      });
      const body = (await res.json()) as OndcQuoteResponse & { error?: string };
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      setOndcQuote(body);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Failed to request ONDC quote.');
    } finally {
      setQuoteBusy(false);
    }
  };

  const handleBookUrbanOrOndc = async (viaOndc: boolean) => {
    setBookingBusy(true);
    setBookingError(null);
    try {
      const isRrts = activeProfile.systemId.toLowerCase().includes('rrts');
      const finalFare = viaOndc && ondcQuote ? ondcQuote.fareBreakdown.totalInr : totalFare;
      const discount =
        viaOndc && ondcQuote
          ? ondcQuote.fareBreakdown.discountInr
          : paymentMode === 'smartcard' && activeSlab
          ? Math.max(0, (activeSlab.standardInr - activeSlab.smartCardOrNcmcInr) * passengerCount)
          : 0;

      const res = await fetch('/api/unified/tickets/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: viaOndc ? 'ondc-qr' : isRrts ? 'rrts' : 'metro',
          cityId: activeProfile.cityId,
          systemName: viaOndc
            ? `${activeProfile.systemName} · ONDC Beckn QR`
            : activeProfile.systemName,
          origin: `${activeSlab?.distanceLabel || 'Zone 1'} Entry Gate`,
          destination: `${activeProfile.modeLabel} Exit Gate`,
          passengers: passengerCount,
          passengerName: passengerName.trim() || 'Alex',
          fareInr: finalFare,
          discountInr: discount,
          paymentMethod:
            viaOndc
              ? 'ONDC UPI Auto-Settle'
              : paymentMode === 'smartcard'
              ? 'NCMC Smart Card Wallet'
              : 'In-App UPI QR',
        }),
      });
      const body = (await res.json()) as {
        ticket?: UnifiedIssuedTicket;
        message?: string;
        error?: string;
      };
      if (!res.ok || !body.ticket) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setIssuedTicket(body.ticket);
      setIssuedMessage(body.message || 'Active QR ticket issued inside TransitGo.');
      window.dispatchEvent(new Event(TICKETS_UPDATED_EVENT));
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to issue ticket in-app.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleBookIndianRailways = async () => {
    setBookingBusy(true);
    setBookingError(null);
    try {
      const res = await fetch('/api/unified/tickets/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'railways',
          cityId: selectedCityId,
          systemName: `Indian Railways · ${activeTrain.trainType}`,
          origin: activeTrain.fromStation,
          destination: activeTrain.toStation,
          passengers: passengerCount,
          passengerName: passengerName.trim() || 'Alex',
          paymentMethod: 'UPI AutoPay · In-App Rail Control',
          trainNumber: activeTrain.trainNumber,
          coachClass: activeTrainClass.className,
          travelDate,
        }),
      });
      const body = (await res.json()) as {
        ticket?: UnifiedIssuedTicket;
        message?: string;
        error?: string;
      };
      if (!res.ok || !body.ticket) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setIssuedTicket(body.ticket);
      setIssuedMessage(body.message || 'Indian Railways PNR confirmed in-app.');
      window.dispatchEvent(new Event(TICKETS_UPDATED_EVENT));
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : 'Unable to confirm Indian Railways booking.'
      );
    } finally {
      setBookingBusy(false);
    }
  };

  const handleRefreshIssuedQr = async () => {
    if (!issuedTicket) return;
    setTicketActionBusy(true);
    setBookingError(null);
    try {
      const res = await fetch(`/api/unified/tickets/${encodeURIComponent(issuedTicket.id)}/refresh-qr`, {
        method: 'POST',
      });
      const body = (await res.json()) as { ticket?: UnifiedIssuedTicket; error?: string };
      if (!res.ok || !body.ticket) throw new Error(body.error || `HTTP ${res.status}`);
      setIssuedTicket(body.ticket);
      setIssuedMessage(`Dynamic gate QR refreshed · Valid until ${body.ticket.qrExpiresAtIst} IST`);
      window.dispatchEvent(new Event(TICKETS_UPDATED_EVENT));
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to refresh QR token.');
    } finally {
      setTicketActionBusy(false);
    }
  };

  const handleCancelIssuedTicket = async () => {
    if (!issuedTicket) return;
    setTicketActionBusy(true);
    setBookingError(null);
    try {
      const res = await fetch(`/api/unified/tickets/${encodeURIComponent(issuedTicket.id)}/cancel`, {
        method: 'POST',
      });
      const body = (await res.json()) as {
        ticket?: UnifiedIssuedTicket;
        message?: string;
        error?: string;
      };
      if (!res.ok || !body.ticket) throw new Error(body.error || `HTTP ${res.status}`);
      setIssuedTicket(body.ticket);
      setIssuedMessage(body.message || 'Ticket cancelled and refund initiated.');
      window.dispatchEvent(new Event(TICKETS_UPDATED_EVENT));
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to cancel ticket.');
    } finally {
      setTicketActionBusy(false);
    }
  };

  const matchedRailAvailClass = railAvail?.classes.find(
    (c) => c.className === activeTrainClass.className
  );
  const railEstimatedTotal = matchedRailAvailClass
    ? matchedRailAvailClass.fareBreakdown.totalInr * passengerCount
    : activeTrainClass.priceInr * passengerCount;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141821]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Unified In-App Ticket & Indian Railways Booking"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl bg-white border border-[#E2E0DA] rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col text-[#141821]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 bg-white border-b border-[#E2E0DA] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center shrink-0">
              <Ticket className="w-5 h-5 text-[#1D4ED8]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-serif font-semibold text-[#141821] leading-tight">
                Unified In-App Ticketing &amp; Rail Control API
              </h2>
              <p className="text-xs text-[#525866]">
                Quote, issue AFC/ONDC QR passes, check Indian Railways seats &amp; book PNRs without leaving TransitGo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-md text-[#525866] hover:text-[#141821] hover:bg-[#F3F1EC] transition-colors"
            aria-label="Close ticket booking"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-2.5 border-b border-[#E2E0DA] flex items-center gap-2 bg-[#F8F7F4] overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setBookingTab('urban');
              setIssuedTicket(null);
              setBookingError(null);
            }}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              bookingTab === 'urban'
                ? 'border-[#1D4ED8] text-[#1D4ED8]'
                : 'border-transparent text-[#525866] hover:text-[#141821]'
            }`}
          >
            Metro · Suburban · City Bus
          </button>
          <button
            type="button"
            onClick={() => {
              setBookingTab('ondc');
              setIssuedTicket(null);
              setBookingError(null);
            }}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              bookingTab === 'ondc'
                ? 'border-[#0F766E] text-[#0F766E]'
                : 'border-transparent text-[#525866] hover:text-[#141821]'
            }`}
          >
            ONDC Beckn QR API
          </button>
          <button
            type="button"
            onClick={() => {
              setBookingTab('railways');
              setIssuedTicket(null);
              setBookingError(null);
            }}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              bookingTab === 'railways'
                ? 'border-[#1D4ED8] text-[#1D4ED8]'
                : 'border-transparent text-[#525866] hover:text-[#141821]'
            }`}
          >
            Indian Railways (103 Trains · Instant PNR)
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 bg-white">
          {bookingError && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-xs text-[#991B1B] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#B91C1C]" aria-hidden="true" />
              <span>{bookingError}</span>
            </div>
          )}

          {/* Issued In-App Ticket / Rail PNR Confirmation Panel */}
          {issuedTicket ? (
            <div className="bg-white border border-[#BFDBFE] rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E0DA] pb-3.5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <CheckCircle2
                      className={`w-4 h-4 ${
                        issuedTicket.status === 'CONFIRMED' ? 'text-[#0F766E]' : 'text-[#B45309]'
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className={
                        issuedTicket.status === 'CONFIRMED'
                          ? 'text-[#0F766E] font-semibold uppercase'
                          : 'text-[#B45309] font-semibold uppercase'
                      }
                    >
                      {issuedTicket.status === 'CONFIRMED'
                        ? 'Issued In-App · Active'
                        : 'Cancelled · Refund Initiated'}
                    </span>
                    <span className="text-[#9CA3AF]">·</span>
                    <span className="text-[#525866]">
                      {issuedTicket.providerMode === 'live-partner'
                        ? 'Live Partner API'
                        : 'Built-in Beckn Sandbox'}
                    </span>
                  </div>
                  <h3 className="text-lg font-serif font-semibold text-[#141821]">
                    {issuedTicket.systemName}
                  </h3>
                  {issuedMessage && (
                    <p className="text-xs text-[#1D4ED8]">{issuedMessage}</p>
                  )}
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-xs text-[#525866]">Total Paid</div>
                  <div className="text-2xl font-bold text-[#141821]">
                    ₹{issuedTicket.fareBreakdown.totalInr.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#F8F7F4] border border-[#E2E0DA] rounded-lg p-4">
                <div className="space-y-2 text-xs flex-1 min-w-0">
                  <div className="font-mono text-[#525866]">
                    Ticket ID: <strong className="text-[#141821]">{issuedTicket.id}</strong> · Order:{' '}
                    <span className="text-[#141821]">{issuedTicket.orderId}</span>
                  </div>
                  {issuedTicket.pnrNumber && (
                    <div className="text-sm font-mono font-bold text-[#0F766E] tabular-nums">
                      PNR: {issuedTicket.pnrNumber} · {issuedTicket.coachBerth}
                    </div>
                  )}
                  {issuedTicket.trainNumber && (
                    <div className="text-xs text-[#141821] font-semibold">
                      #{issuedTicket.trainNumber} {issuedTicket.trainName} ({issuedTicket.coachClass})
                    </div>
                  )}
                  <div className="text-[#525866]">
                    {issuedTicket.origin} → {issuedTicket.destination}
                  </div>
                  <div className="text-[#525866] font-mono tabular-nums">
                    Passenger: {issuedTicket.passengerName} ({issuedTicket.passengers})
                    {issuedTicket.travelDate ? ` · Date: ${issuedTicket.travelDate}` : ''}
                    {` · QR Valid Until ${issuedTicket.qrExpiresAtIst} IST`}
                  </div>
                  {issuedTicket.refundAmountInr !== undefined && (
                    <div className="text-[#B45309] font-mono font-medium">
                      Refund Queued: ₹{issuedTicket.refundAmountInr.toLocaleString('en-IN')} via{' '}
                      {issuedTicket.paymentMethod}
                    </div>
                  )}
                </div>

                <div className="flex flex-col items-center gap-1.5 shrink-0">
                  <InlineTicketQr payload={issuedTicket.qrPayload} />
                  <span className="text-[11px] font-mono text-[#1D4ED8] font-medium tabular-nums">
                    {issuedTicket.qrToken}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {issuedTicket.status === 'CONFIRMED' && (
                    <>
                      <button
                        type="button"
                        disabled={ticketActionBusy}
                        onClick={handleRefreshIssuedQr}
                        className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] text-xs font-medium text-[#141821] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-[#1D4ED8] ${ticketActionBusy ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>Refresh QR</span>
                      </button>
                      <button
                        type="button"
                        disabled={ticketActionBusy}
                        onClick={handleCancelIssuedTicket}
                        className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-xs font-medium text-[#B91C1C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Cancel &amp; Refund</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        issuedTicket.pnrNumber
                          ? `TransitGo Rail PNR ${issuedTicket.pnrNumber} | #${issuedTicket.trainNumber} ${issuedTicket.trainName} | ${issuedTicket.coachBerth} | ₹${issuedTicket.fareBreakdown.totalInr}`
                          : `TransitGo Pass ${issuedTicket.id} | ${issuedTicket.systemName} | Token ${issuedTicket.qrToken} | ₹${issuedTicket.fareBreakdown.totalInr}`,
                        'issued-receipt'
                      )
                    }
                    className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] text-xs font-medium text-[#141821] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {copiedId === 'issued-receipt' ? (
                      <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'issued-receipt' ? 'Copied' : 'Copy Receipt'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIssuedTicket(null);
                    setIssuedMessage(null);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Book Another Ticket
                </button>
              </div>
            </div>
          ) : bookingTab === 'urban' ? (
            <>
              {/* City + System Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">Select City</label>
                  <select
                    value={selectedCityId}
                    onChange={(e) => {
                      const nextCity = e.target.value;
                      setSelectedCityId(nextCity);
                      const firstSys = ticketingProfiles.find((p) => p.cityId === nextCity);
                      if (firstSys) setSelectedSystemId(firstSys.systemId);
                    }}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-[#F8F7F4] border border-[#E2E0DA] rounded-md text-[#141821] focus:outline-none focus:border-[#1D4ED8]"
                  >
                    {cities
                      .filter((c) => ticketingProfiles.some((t) => t.cityId === c.id))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">
                    Transit Operator
                  </label>
                  <select
                    value={activeProfile.systemId}
                    onChange={(e) => setSelectedSystemId(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-[#F8F7F4] border border-[#E2E0DA] rounded-md text-[#141821] focus:outline-none focus:border-[#1D4ED8]"
                  >
                    {cityProfiles.map((p) => (
                      <option key={p.systemId} value={p.systemId}>
                        {p.systemName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Distance Slab Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#141821]">
                    1. Choose Distance / Zone
                  </label>
                  <span className="text-xs font-mono text-[#525866] tabular-nums">
                    Range: ₹{activeProfile.minFareInr} – ₹{activeProfile.maxFareInr}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeProfile.fareSlabs.map((slab, idx) => (
                    <button
                      key={slab.distanceLabel}
                      type="button"
                      onClick={() => setSelectedSlabIdx(idx)}
                      className={`p-3 text-left rounded-md border transition-colors flex items-center justify-between gap-3 ${
                        selectedSlabIdx === idx
                          ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                          : 'border-[#E2E0DA] bg-[#F8F7F4] hover:bg-[#F3F1EC]'
                      }`}
                    >
                      <span className="text-xs font-medium text-[#141821]">{slab.distanceLabel}</span>
                      <span className="text-sm font-mono font-semibold tabular-nums text-[#1D4ED8]">
                        ₹
                        {paymentMode === 'smartcard'
                          ? slab.smartCardOrNcmcInr
                          : slab.acOrPremiumInr && paymentMode === 'ac'
                          ? slab.acOrPremiumInr
                          : slab.standardInr}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Ticket Type + Passenger Count */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                <div className="sm:col-span-8 space-y-1.5">
                  <label className="block text-xs font-semibold text-[#141821]">
                    2. Ticket / Card Format
                  </label>
                  <div className="flex flex-wrap gap-1.5 p-1 bg-[#F3F1EC] rounded-md border border-[#E2E0DA]">
                    <button
                      type="button"
                      onClick={() => setPaymentMode('smartcard')}
                      className={`flex-1 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                        paymentMode === 'smartcard'
                          ? 'bg-[#1D4ED8] text-white font-semibold'
                          : 'text-[#525866] hover:text-[#141821]'
                      }`}
                    >
                      NCMC / Smart Card
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMode('qr')}
                      className={`flex-1 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                        paymentMode === 'qr'
                          ? 'bg-[#1D4ED8] text-white font-semibold'
                          : 'text-[#525866] hover:text-[#141821]'
                      }`}
                    >
                      Single QR / Token
                    </button>
                    {activeSlab?.acOrPremiumInr && (
                      <button
                        type="button"
                        onClick={() => setPaymentMode('ac')}
                        className={`flex-1 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                          paymentMode === 'ac'
                            ? 'bg-[#1D4ED8] text-white font-semibold'
                            : 'text-[#525866] hover:text-[#141821]'
                        }`}
                      >
                        AC / Premium
                      </button>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-4 space-y-1.5">
                  <label className="block text-xs font-semibold text-[#141821]">Passengers</label>
                  <div className="flex items-center border border-[#E2E0DA] rounded-md overflow-hidden bg-[#F8F7F4]">
                    <button
                      type="button"
                      onClick={() => setPassengerCount((c) => Math.max(1, c - 1))}
                      className="px-3.5 py-2 text-sm font-semibold text-[#141821] hover:bg-[#EFECE6]"
                    >
                      −
                    </button>
                    <span className="flex-1 text-center text-sm font-mono font-semibold tabular-nums text-[#141821]">
                      {passengerCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPassengerCount((c) => Math.min(6, c + 1))}
                      className="px-3.5 py-2 text-sm font-semibold text-[#141821] hover:bg-[#EFECE6]"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-xs text-[#525866] leading-relaxed bg-[#F8F7F4] border border-[#E2E0DA] rounded-md p-3.5">
                {activeProfile.smartCardDiscountNote}
              </p>

              {/* Total Fare & Primary In-App API Issuance */}
              <div className="bg-[#F8F7F4] border border-[#E2E0DA] rounded-lg p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono text-[#525866] uppercase">
                      Official Fare Total · {passengerCount}{' '}
                      {passengerCount === 1 ? 'Rider' : 'Riders'}
                    </div>
                    <div className="text-3xl font-mono font-bold tabular-nums text-[#141821] mt-0.5">
                      ₹{totalFare.toLocaleString('en-IN')}
                    </div>
                    {activeProfile.dayPassInr && (
                      <div className="text-xs text-[#0F766E] font-medium mt-0.5">
                        Unlimited Day Pass available: ₹{activeProfile.dayPassInr}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={bookingBusy}
                    onClick={() => handleBookUrbanOrOndc(false)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white rounded-md transition-colors whitespace-nowrap"
                  >
                    <QrCode className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {bookingBusy ? 'Issuing Gate QR...' : 'Issue AFC Gate QR In-App'}
                    </span>
                  </button>
                </div>

                {/* Quiet secondary external operator fallbacks */}
                <div className="pt-3 border-t border-[#E2E0DA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#525866]">
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={activeProfile.directBookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#141821] hover:text-[#1D4ED8]"
                    >
                      <span>Operator Portal</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    {activeProfile.secondaryBookUrl && (
                      <a
                        href={activeProfile.secondaryBookUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#141821] hover:text-[#0F766E]"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>WhatsApp Bot</span>
                      </a>
                    )}
                  </div>
                  {activeProfile.whatsappNumber && (
                    <button
                      type="button"
                      onClick={() => handleCopy(activeProfile.whatsappNumber || '', 'wa')}
                      className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline font-mono"
                    >
                      {copiedId === 'wa' ? (
                        <Check className="w-3.5 h-3.5 text-[#0F766E]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === 'wa' ? 'Copied WA' : activeProfile.whatsappNumber}</span>
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : bookingTab === 'ondc' ? (
            <>
              {/* ONDC Beckn In-App Quote -> Confirm Flow */}
              <div className="p-4 bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase text-[#0F766E] font-semibold">
                    <QrCode className="w-4 h-4" aria-hidden="true" />
                    <span>ONDC Beckn Mobility API · In-App Flow</span>
                  </span>
                  <span className="text-xs font-mono text-[#0F766E]">Zero Markup</span>
                </div>
                <p className="text-xs text-[#141821] leading-relaxed">
                  Execute Beckn <strong>search → quote → confirm</strong> directly inside TransitGo to receive an interoperable Metro / Bus / Water Metro QR pass without redirecting to third-party apps.
                </p>
              </div>

              <div className="bg-[#F8F7F4] border border-[#E2E0DA] rounded-lg p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E0DA] pb-3">
                  <div>
                    <div className="text-[11px] font-mono text-[#525866] uppercase">
                      ONDC Transit Order · {activeProfile.cityId.toUpperCase()}
                    </div>
                    <div className="text-base font-serif font-semibold text-[#141821]">
                      {activeProfile.systemName}
                    </div>
                    <div className="text-xs text-[#525866] mt-0.5">
                      {passengerCount} {passengerCount === 1 ? 'Rider' : 'Riders'} ·{' '}
                      {activeSlab?.distanceLabel}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="text-2xl font-mono font-bold text-[#0F766E]">
                      ₹{(ondcQuote ? ondcQuote.fareBreakdown.totalInr : totalFare).toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] font-mono text-[#525866]">
                      {ondcQuote ? `Quote Valid · ${ondcQuote.quoteExpiresAtIst} IST` : 'Estimated Official Fare'}
                    </div>
                  </div>
                </div>

                {ondcQuote && (
                  <div className="p-3.5 bg-white border border-[#A7F3D0] rounded-md space-y-1.5 text-xs font-mono tabular-nums">
                    <div className="flex items-center justify-between text-[#0F766E] font-semibold">
                      <span>Beckn Txn: {ondcQuote.transactionId}</span>
                      <span>
                        {ondcQuote.providerMode === 'live-partner'
                          ? 'Live ONDC BAP'
                          : 'Beckn Sandbox'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#525866]">
                      <span>Base Fare ({ondcQuote.passengers} pax)</span>
                      <span>₹{ondcQuote.fareBreakdown.baseFareInr}</span>
                    </div>
                    {ondcQuote.fareBreakdown.discountInr > 0 && (
                      <div className="flex items-center justify-between text-[#0F766E]">
                        <span>NCMC / Smart Card 10% Discount</span>
                        <span>−₹{ondcQuote.fareBreakdown.discountInr}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[#141821] font-bold pt-1 border-t border-[#E2E0DA]">
                      <span>Net Payable</span>
                      <span>₹{ondcQuote.fareBreakdown.totalInr}</span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={quoteBusy}
                    onClick={handleFetchOndcQuote}
                    className="min-h-[42px] px-4 py-2 text-xs font-medium text-[#141821] bg-white hover:bg-[#F3F1EC] border border-[#E2E0DA] rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#0F766E] ${quoteBusy ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{quoteBusy ? 'Fetching Quote...' : ondcQuote ? 'Refresh ONDC Quote' : '1. Get Live ONDC Quote'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={bookingBusy}
                    onClick={() => handleBookUrbanOrOndc(true)}
                    className="min-h-[42px] flex-1 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 rounded-md inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <QrCode className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {bookingBusy ? 'Confirming Order...' : '2. Confirm & Issue ONDC QR In-App'}
                    </span>
                  </button>
                </div>

                {/* Quiet secondary external ONDC directory links */}
                <div className="pt-3 border-t border-[#E2E0DA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#525866]">
                  <span>External ONDC buyer apps:</span>
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href="https://nammayatri.in"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#141821] hover:text-[#0F766E]"
                    >
                      <span>Namma Yatri</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="https://www.redbus.in/metro"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#141821] hover:text-[#0F766E]"
                    >
                      <span>redBus Metro</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="https://www.ondc.org/network-participants/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#141821] hover:text-[#0F766E]"
                    >
                      <span>ONDC Directory</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Indian Railways In-App Search, Seat Availability & Booking */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#141821]">
                    Select Indian Railways / Namo Bharat Train ({filteredRailTrains.length} of{' '}
                    {indianRailways.length})
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-7 flex items-center gap-2 bg-[#F8F7F4] border border-[#E2E0DA] focus-within:border-[#1D4ED8] rounded-md px-3 min-h-[40px]">
                    <Search className="w-3.5 h-3.5 text-[#525866] shrink-0" aria-hidden="true" />
                    <input
                      type="text"
                      value={railQuery}
                      onChange={(e) => setRailQuery(e.target.value)}
                      placeholder="Search train #, name, or code (NDLS, CSMT, HWH)..."
                      aria-label="Search Indian Railways trains"
                      className="w-full text-xs text-[#141821] placeholder:text-[#6B7280] bg-transparent focus:outline-none"
                    />
                  </div>
                  <select
                    value={railCategory}
                    onChange={(e) => setRailCategory(e.target.value)}
                    aria-label="Filter train category"
                    className="sm:col-span-5 min-h-[40px] px-3 bg-[#F8F7F4] border border-[#E2E0DA] rounded-md text-xs text-[#141821] focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="ALL">All Categories ({indianRailways.length})</option>
                    {railCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1">
                  {filteredRailTrains.length === 0 ? (
                    <div className="p-4 text-center text-xs text-[#525866] bg-[#F8F7F4] border border-[#E2E0DA] rounded-md">
                      No trains matched "{railQuery}". Clear the search or switch category.
                    </div>
                  ) : (
                    filteredRailTrains.map((train) => (
                      <button
                        key={train.id}
                        type="button"
                        onClick={() => {
                          setSelectedTrainId(train.id);
                          setSelectedClassIdx(0);
                        }}
                        className={`w-full p-3 text-left rounded-md border transition-colors ${
                          activeTrain.id === train.id
                            ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                            : 'border-[#E2E0DA] bg-[#F8F7F4] hover:bg-[#F3F1EC]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Train className="w-4 h-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                            <span className="text-sm font-semibold text-[#141821] truncate">
                              {train.trainNumber} · {train.trainName}
                            </span>
                          </div>
                          <span className="text-xs font-mono text-[#525866] tabular-nums shrink-0">
                            {train.trainType} · {train.durationLabel}
                          </span>
                        </div>
                        <div className="text-xs text-[#525866] mt-1">
                          {train.fromStation} ({train.departureTimeIst}) → {train.toStation} (
                          {train.arrivalTimeIst}) · {train.frequency}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Date + Passenger Name + Count */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-[#525866] mb-1">
                    Journey Date
                  </label>
                  <input
                    type="date"
                    value={travelDate}
                    onChange={(e) => setTravelDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-xs font-mono bg-[#F8F7F4] border border-[#E2E0DA] rounded-md text-[#141821] focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-xs font-medium text-[#525866] mb-1">
                    Lead Passenger Name
                  </label>
                  <input
                    type="text"
                    value={passengerName}
                    maxLength={50}
                    onChange={(e) => setPassengerName(e.target.value)}
                    placeholder="Alex"
                    className="w-full min-h-[40px] px-3 py-2 text-xs bg-[#F8F7F4] border border-[#E2E0DA] rounded-md text-[#141821] focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-[#525866] mb-1">
                    Passengers
                  </label>
                  <div className="flex items-center border border-[#E2E0DA] rounded-md overflow-hidden bg-[#F8F7F4] min-h-[40px]">
                    <button
                      type="button"
                      onClick={() => setPassengerCount((c) => Math.max(1, c - 1))}
                      className="px-3 py-2 text-sm font-semibold text-[#141821] hover:bg-[#EFECE6]"
                    >
                      −
                    </button>
                    <span className="flex-1 text-center text-sm font-mono font-semibold tabular-nums text-[#141821]">
                      {passengerCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPassengerCount((c) => Math.min(6, c + 1))}
                      className="px-3 py-2 text-sm font-semibold text-[#141821] hover:bg-[#EFECE6]"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Coach Class + Live Seat Availability */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-[#141821]">
                    Coach Class &amp; Live Seat Availability
                  </label>
                  <span className="text-[11px] font-mono text-[#525866]">
                    {availLoading
                      ? 'Checking seats...'
                      : railAvail?.providerMode === 'live-partner'
                      ? 'Live Partner API'
                      : 'Built-in Schedule Engine'}
                  </span>
                </div>
                {availError && (
                  <p className="text-xs text-[#B45309]">{availError}</p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {activeTrain.faresInr.map((f, idx) => {
                    const liveClass = railAvail?.classes.find((c) => c.className === f.className);
                    const availStr = liveClass?.availabilityStatus || 'Checking...';
                    const isAvail =
                      availStr.startsWith('AVAILABLE') || availStr.startsWith('OPEN') || availStr.startsWith('LIVE');
                    return (
                      <button
                        key={f.className}
                        type="button"
                        onClick={() => setSelectedClassIdx(idx)}
                        className={`p-3 rounded-md border text-left transition-colors ${
                          selectedClassIdx === idx
                            ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                            : 'border-[#E2E0DA] bg-[#F8F7F4] hover:bg-[#F3F1EC]'
                        }`}
                      >
                        <div className="text-xs text-[#525866] font-medium">{f.className}</div>
                        <div className="text-base font-mono font-semibold text-[#141821] tabular-nums mt-0.5">
                          ₹{(liveClass?.fareBreakdown.totalInr ?? f.priceInr).toLocaleString('en-IN')}
                        </div>
                        <div
                          className={`text-[11px] font-mono font-medium mt-1 ${
                            isAvail ? 'text-[#0F766E]' : 'text-[#B45309]'
                          }`}
                        >
                          {availStr}
                          {liveClass ? ` · ${liveClass.confirmProbabilityPct}%` : ''}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Fare Breakup + In-App Booking Action */}
              <div className="bg-[#F8F7F4] border border-[#E2E0DA] rounded-lg p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-mono text-[#525866] uppercase">
                      All-Inclusive Fare ({passengerCount}{' '}
                      {passengerCount === 1 ? 'Pax' : 'Pax'}) · {activeTrainClass.className}
                    </div>
                    <div className="text-3xl font-mono font-bold text-[#141821] tabular-nums mt-0.5">
                      ₹{railEstimatedTotal.toLocaleString('en-IN')}
                    </div>
                    {matchedRailAvailClass && (
                      <div className="text-[11px] font-mono text-[#525866] tabular-nums mt-1">
                        Base ₹{matchedRailAvailClass.fareBreakdown.baseFareInr * passengerCount} · Res/SF ₹
                        {(matchedRailAvailClass.fareBreakdown.reservationChargeInr +
                          matchedRailAvailClass.fareBreakdown.superfastChargeInr) *
                          passengerCount}
                        {matchedRailAvailClass.fareBreakdown.gstInr > 0
                          ? ` · 5% GST ₹${matchedRailAvailClass.fareBreakdown.gstInr * passengerCount}`
                          : ' · GST ₹0'}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={bookingBusy}
                    onClick={handleBookIndianRailways}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white rounded-md transition-colors whitespace-nowrap"
                  >
                    <Train className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {bookingBusy ? 'Issuing PNR...' : 'Confirm Booking In-App (Instant PNR)'}
                    </span>
                  </button>
                </div>

                {/* Quiet secondary external IRCTC / UTS fallback links */}
                <div className="pt-3 border-t border-[#E2E0DA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#525866]">
                  <span>{activeTrain.fromStation} → {activeTrain.toStation}</span>
                  <div className="flex items-center gap-3">
                    <a
                      href={activeTrain.irctcUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#141821] hover:text-[#1D4ED8]"
                    >
                      <span>IRCTC Website</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    {activeTrain.utsAvailable && (
                      <a
                        href="https://www.utsonmobile.indianrail.gov.in"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#141821] hover:text-[#0F766E]"
                      >
                        <span>UTS Mobile</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
