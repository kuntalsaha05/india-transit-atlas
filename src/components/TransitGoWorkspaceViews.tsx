import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  Briefcase,
  CalendarClock,
  Check,
  Database,
  ExternalLink,
  Globe,
  Home,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plane,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  Ticket,
  Train,
  Trash2,
} from 'lucide-react';
import { SupportedLang, useLanguage } from '../context/LanguageContext';
import { useTransitData } from '../context/TransitDataContext';
import { ModeId } from '../types/transit';
import {
  GatewayStatusResponse,
  TICKETS_UPDATED_EVENT,
  UnifiedIssuedTicket,
  hashQrSeed,
} from '../types/unifiedGateway';
import { isStaticPagesDeployment } from '../utils/staticPagesRuntime';
import { AnalyticsTechExpansionView } from './AnalyticsTechExpansionView';
import { CitiesDirectoryView } from './CitiesDirectoryView';
import { CommuterVaultBar } from './CommuterVaultBar';
import { InteractiveMapView } from './InteractiveMapView';
import { PWAInstallButton } from './PWAInstallControls';
import { RailwaysRunningStatusBoard } from './RailwaysRunningStatusBoard';
import { RealTimeNetworkStatus } from './RealTimeNetworkStatus';
import { ResearchHistoryRegistryView } from './ResearchHistoryRegistryView';
import { SuburbanDepartureBoard } from './SuburbanDepartureBoard';
import { SystemsDirectoryView } from './SystemsDirectoryView';
import { TripPlannerView } from './TripPlannerView';

interface WorkspaceHeaderProps {
  kicker: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  rightSlot?: React.ReactNode;
}

const WorkspaceHeader: React.FC<WorkspaceHeaderProps> = ({
  kicker,
  title,
  subtitle,
  icon: Icon,
  rightSlot,
}) => (
  <div className="bg-white border-b border-[#E2E0DA] px-5 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
    <div className="flex items-start gap-3">
      <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center shrink-0 mt-0.5">
        <Icon className="w-5 h-5 text-[#1D4ED8]" aria-hidden="true" />
      </div>
      <div>
        <div className="text-[11px] font-mono uppercase tracking-wider text-[#1D4ED8]">
          {kicker}
        </div>
        <h1 className="text-xl sm:text-2xl font-serif font-semibold text-[#141821] tracking-tight mt-0.5">
          {title}
        </h1>
        <p className="text-xs text-[#525866] mt-0.5 max-w-2xl">{subtitle}</p>
      </div>
    </div>
    {rightSlot}
  </div>
);

interface SchedulesWorkspaceProps {
  activeCityId: string;
  selectedModeId: ModeId | 'all';
  selectedSystemId: string | null;
  onSelectMode: (m: ModeId | 'all') => void;
  onSelectSystem: (id: string | null) => void;
  onSelectCity: (id: string) => void;
  onOpenMapCity: (id: string) => void;
  initialRailTrainNumber?: string | null;
  railSelectNonce?: number;
}

export const SchedulesWorkspace: React.FC<SchedulesWorkspaceProps> = ({
  activeCityId,
  selectedModeId,
  selectedSystemId,
  onSelectMode,
  onSelectSystem,
  onSelectCity,
  onOpenMapCity,
  initialRailTrainNumber = null,
  railSelectNonce = 0,
}) => {
  const [subTab, setSubTab] = useState<'boards' | 'railways' | 'systems'>(
    initialRailTrainNumber ? 'railways' : 'boards'
  );

  React.useEffect(() => {
    if (railSelectNonce > 0 && initialRailTrainNumber) {
      setSubTab('railways');
    }
  }, [railSelectNonce, initialRailTrainNumber]);

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#141821] pb-20 lg:pb-12">
      <WorkspaceHeader
        kicker="Live IST Timetables & Rolling Stock"
        title="Schedules & Lines"
        subtitle="GTFS-compatible Suburban EMU & RRTS platform boards, intercity Indian Railways running status & PNR lookup, and all 8 transport mode specifications."
        icon={CalendarClock}
        rightSlot={
          <div className="flex items-center gap-1 p-1 bg-[#F3F1EC] border border-[#E2E0DA] rounded-lg self-start sm:self-auto">
            {(
              [
                { id: 'boards', label: 'EMU & RRTS Boards' },
                { id: 'railways', label: 'Indian Railways' },
                { id: 'systems', label: 'All Lines & Systems' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  subTab === tab.id
                    ? 'bg-[#1D4ED8] text-white font-semibold'
                    : 'text-[#525866] hover:text-[#141821]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
      />

      <div className={subTab === 'systems' ? 'py-6' : 'p-4 sm:p-6'}>
        {subTab === 'boards' && <SuburbanDepartureBoard activeCityId={activeCityId} />}
        {subTab === 'railways' && (
          <RailwaysRunningStatusBoard initialTrainNumber={initialRailTrainNumber} />
        )}
        {subTab === 'systems' && (
          <SystemsDirectoryView
            selectedModeId={selectedModeId}
            selectedSystemId={selectedSystemId}
            onSelectMode={onSelectMode}
            onSelectSystem={onSelectSystem}
            onSelectCity={onSelectCity}
            onOpenMapCity={onOpenMapCity}
          />
        )}
      </div>
    </div>
  );
};

interface TicketsWalletWorkspaceProps {
  activeCityId: string;
  onOpenMapCity: (cityId: string, stationId?: string) => void;
  onOpenBooking: (cityId?: string, systemId?: string) => void;
  onPlanCommute: (cityId: string, originName: string, destinationName: string) => void;
}

/** Deterministic crisp inline SVG QR visual representing an active TransitGo ONDC/NCMC pass token */
const UnifiedPassQrSvg: React.FC<{ seed: number }> = ({ seed }) => {
  const cells: { x: number; y: number }[] = [];
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const inFinder =
        (r < 3 && c < 3) || (r < 3 && c > 7) || (r > 7 && c < 3);
      if (inFinder) continue;
      if (((r * 17 + c * 31 + seed * 13) % 7) < 3) {
        cells.push({ x: c * 8 + 8, y: r * 8 + 8 });
      }
    }
  }
  return (
    <svg
      viewBox="0 0 104 104"
      className="w-24 h-24 rounded-md bg-white border border-[#E2E0DA] p-1.5 shrink-0"
      aria-label="Active Unified Pass QR Code"
    >
      {/* 3 finder squares */}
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

export const TicketsWalletWorkspace: React.FC<TicketsWalletWorkspaceProps> = ({
  activeCityId,
  onOpenMapCity,
  onOpenBooking,
  onPlanCommute,
}) => {
  const { cities, ticketingProfiles } = useTransitData();
  const activeCity = cities.find((c) => c.id === activeCityId) ?? cities[0];
  const cityTickets = ticketingProfiles.filter((t) => t.cityId === activeCityId);
  const shownTickets = cityTickets.length > 0 ? cityTickets : ticketingProfiles.slice(0, 6);
  const [qrSeed, setQrSeed] = useState<number>(42);
  const [passToken, setPassToken] = useState<string>('TG-NCMC-8492');
  const [issuedTickets, setIssuedTickets] = useState<UnifiedIssuedTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState<boolean>(false);
  const [ticketBanner, setTicketBanner] = useState<string | null>(null);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);

  const loadUnifiedTickets = React.useCallback(async () => {
    setTicketsLoading(true);
    try {
      const res = await fetch('/api/unified/tickets');
      const body = (await res.json()) as { tickets?: UnifiedIssuedTicket[] };
      if (res.ok && Array.isArray(body.tickets)) {
        setIssuedTickets(body.tickets);
      }
    } catch {
      // non-blocking
    } finally {
      setTicketsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUnifiedTickets();
    const onUpdated = () => {
      loadUnifiedTickets();
    };
    window.addEventListener(TICKETS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, onUpdated);
  }, [loadUnifiedTickets]);

  const handleRefreshTicketQr = async (ticketId: string) => {
    setBusyTicketId(ticketId);
    setTicketError(null);
    setTicketBanner(null);
    try {
      const res = await fetch(`/api/unified/tickets/${encodeURIComponent(ticketId)}/refresh-qr`, {
        method: 'POST',
      });
      const body = (await res.json()) as { ticket?: UnifiedIssuedTicket; error?: string };
      if (!res.ok || !body.ticket) throw new Error(body.error || `HTTP ${res.status}`);
      setIssuedTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? body.ticket! : t))
      );
      setTicketBanner(`Dynamic gate QR refreshed for ${ticketId} (valid until ${body.ticket.qrExpiresAtIst} IST).`);
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Unable to refresh QR token.');
    } finally {
      setBusyTicketId(null);
    }
  };

  const handleCancelTicket = async (ticketId: string) => {
    setBusyTicketId(ticketId);
    setTicketError(null);
    setTicketBanner(null);
    try {
      const res = await fetch(`/api/unified/tickets/${encodeURIComponent(ticketId)}/cancel`, {
        method: 'POST',
      });
      const body = (await res.json()) as {
        ticket?: UnifiedIssuedTicket;
        message?: string;
        error?: string;
      };
      if (!res.ok || !body.ticket) throw new Error(body.error || `HTTP ${res.status}`);
      setIssuedTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? body.ticket! : t))
      );
      setTicketBanner(body.message || `Ticket ${ticketId} cancelled in-app.`);
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Unable to cancel ticket.');
    } finally {
      setBusyTicketId(null);
    }
  };

  const refreshPassToken = () => {
    const nextSeed = (qrSeed + 17) % 97;
    setQrSeed(nextSeed);
    setPassToken(`TG-NCMC-${Math.floor(1000 + ((Date.now() + nextSeed * 91) % 8999))}`);
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#141821] pb-20 lg:pb-12">
      <WorkspaceHeader
        kicker={`Alex’s Unified Commuter Wallet · ${activeCity.name}`}
        title="Tickets & Wallet"
        subtitle="Issue, refresh, and cancel AFC/ONDC QR passes and Indian Railways PNRs directly inside TransitGo via the Unified Control API."
        icon={Ticket}
        rightSlot={
          <button
            type="button"
            onClick={() => onOpenBooking(activeCityId)}
            className="min-h-[42px] px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <Ticket className="w-4 h-4" aria-hidden="true" />
            <span>Issue Ticket / Rail PNR In-App</span>
          </button>
        }
      />

      <div className="p-4 sm:p-6 space-y-6">
        {/* Active Unified Pass Hero Card */}
        <div className="bg-white border border-[#E2E0DA] rounded-lg p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <QrCode className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
              <span className="text-[#0F766E] uppercase tracking-wider font-semibold">
                Unified Transit Pass · Active
              </span>
              <span className="text-[#9CA3AF]">·</span>
              <span className="text-[#525866]">{passToken}</span>
            </div>
            <h2 className="text-xl font-serif font-semibold text-[#141821]">
              Alex — {activeCity.name.replace(' (NCR)', '').replace(' (MMR)', '')} Multi-Modal NCMC &amp; ONDC Pass
            </h2>
            <p className="text-xs text-[#525866] leading-relaxed">
              Valid across {activeCity.name} Metro AFC gates, city electric buses, and ONDC scooter docks. Refresh your dynamic gate QR token anytime or issue metro &amp; railway tickets directly in-app.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={refreshPassToken}
                className="min-h-[38px] px-3.5 py-2 rounded-md bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] text-xs font-medium text-[#141821] inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                <span>Refresh Dynamic QR</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenBooking(activeCityId)}
                className="min-h-[38px] px-3.5 py-2 rounded-md bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Ticket className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Book QR Pass or Rail PNR</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4 bg-[#F8F7F4] border border-[#E2E0DA] rounded-lg p-3.5 self-start md:self-auto">
            <UnifiedPassQrSvg seed={qrSeed} />
            <div className="space-y-1 text-xs">
              <div className="font-mono text-[11px] text-[#1D4ED8] uppercase font-medium">
                Gate Scanner Ready
              </div>
              <div className="font-semibold text-[#141821]">10% NCMC Discount</div>
              <div className="text-[11px] text-[#525866]">Metro · Bus · Water · Scooter</div>
              <div className="font-mono text-[11px] text-[#0F766E] font-medium tabular-nums pt-1">
                Token: {passToken}
              </div>
            </div>
          </div>
        </div>

        {/* Live In-App Issued Tickets & Rail PNRs Ledger */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-serif font-semibold text-[#141821]">
                Active In-App Tickets &amp; Indian Railways PNRs
              </h2>
              <p className="text-xs text-[#525866]">
                Managed end-to-end via Unified Control API — rotate gate QR codes or cancel with instant refund right here.
              </p>
            </div>
            <button
              type="button"
              onClick={loadUnifiedTickets}
              disabled={ticketsLoading}
              className="min-h-[36px] px-3 py-1.5 rounded-md bg-white hover:bg-[#F3F1EC] border border-[#E2E0DA] text-xs font-mono text-[#525866] inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#1D4ED8] ${ticketsLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{issuedTickets.length} records</span>
            </button>
          </div>

          {ticketBanner && (
            <div className="p-3 bg-[#ECFDF5] border border-[#A7F3D0] rounded-md text-xs text-[#0F766E]">
              {ticketBanner}
            </div>
          )}
          {ticketError && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-xs text-[#991B1B]">
              {ticketError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {issuedTickets.map((tkt) => {
              const isConfirmed = tkt.status === 'CONFIRMED';
              const isBusy = busyTicketId === tkt.id;
              return (
                <div
                  key={tkt.id}
                  className={`bg-white border rounded-lg p-4 flex flex-col sm:flex-row items-start justify-between gap-4 ${
                    isConfirmed ? 'border-[#E2E0DA]' : 'border-[#E2E0DA] opacity-75'
                  }`}
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                      <span
                        className={
                          isConfirmed
                            ? 'text-[#0F766E] font-semibold uppercase'
                            : 'text-[#B45309] font-semibold uppercase'
                        }
                      >
                        {tkt.status}
                      </span>
                      <span className="text-[#9CA3AF]">·</span>
                      <span className="text-[#1D4ED8]">{tkt.id}</span>
                      <span className="text-[#9CA3AF]">·</span>
                      <span className="text-[#525866]">
                        {tkt.providerMode === 'live-partner' ? 'Live API' : 'Beckn Sandbox'}
                      </span>
                    </div>

                    <div className="text-sm font-serif font-semibold text-[#141821] truncate">
                      {tkt.systemName}
                    </div>

                    {tkt.pnrNumber && (
                      <div className="text-xs font-mono font-semibold text-[#0F766E] tabular-nums">
                        PNR {tkt.pnrNumber} · #{tkt.trainNumber} · {tkt.coachBerth}
                      </div>
                    )}

                    <div className="text-xs text-[#525866]">
                      {tkt.origin} → {tkt.destination}
                    </div>

                    <div className="text-[11px] font-mono text-[#525866] tabular-nums">
                      ₹{tkt.fareBreakdown.totalInr.toLocaleString('en-IN')} · {tkt.passengers} pax ·{' '}
                      {tkt.travelDate ? `Date ${tkt.travelDate}` : `Valid until ${tkt.qrExpiresAtIst} IST`}
                      {tkt.refundAmountInr !== undefined
                        ? ` · Refund ₹${tkt.refundAmountInr.toLocaleString('en-IN')}`
                        : ''}
                    </div>

                    <div className="pt-2 flex flex-wrap items-center gap-2">
                      {isConfirmed && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRefreshTicketQr(tkt.id)}
                            className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] text-xs font-medium text-[#141821] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 text-[#1D4ED8] ${isBusy ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>Refresh QR</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCancelTicket(tkt.id)}
                            className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-xs font-medium text-[#B91C1C] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Cancel &amp; Refund</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-1 shrink-0">
                    <UnifiedPassQrSvg seed={hashQrSeed(tkt.qrPayload)} />
                    <span className="text-[10px] font-mono text-[#525866] tabular-nums">
                      {tkt.qrToken}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* NCMC Vault & Saved Commutes */}
        <CommuterVaultBar
          activeCityId={activeCityId}
          onOpenMapCity={onOpenMapCity}
          onOpenBooking={onOpenBooking}
          onPlanCommute={onPlanCommute}
        />

        {/* Direct 2026 Official Operator Tariff Grid */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-serif font-semibold text-[#141821]">
              Official 2026 Fares &amp; Direct Portals · {activeCity.name}
            </h2>
            <span className="text-xs font-mono text-[#525866] tabular-nums">
              {shownTickets.length} operators
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {shownTickets.map((ticket) => (
              <div
                key={ticket.systemId}
                className="bg-white border border-[#E2E0DA] rounded-lg p-5 flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#525866]">
                    <span className="uppercase text-[#1D4ED8] font-medium">{ticket.modeLabel}</span>
                    <span>{ticket.bookingMethod}</span>
                  </div>
                  <h3 className="text-base font-serif font-semibold text-[#141821] mt-1.5">
                    {ticket.systemName}
                  </h3>
                  <div className="mt-2.5 flex items-baseline gap-2 tabular-nums">
                    <span className="text-2xl font-mono font-bold text-[#141821]">
                      ₹{ticket.minFareInr} – ₹{ticket.maxFareInr}
                    </span>
                    {ticket.dayPassInr && (
                      <span className="text-xs font-mono text-[#0F766E] font-medium">
                        · Day Pass ₹{ticket.dayPassInr}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-[#525866] leading-relaxed">
                    {ticket.smartCardDiscountNote}
                  </p>
                </div>
                <div className="pt-3 border-t border-[#E2E0DA] flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenBooking(ticket.cityId, ticket.systemId)}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors"
                  >
                    Issue QR In-App
                  </button>
                  <a
                    href={ticket.secondaryBookUrl || ticket.directBookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3 py-2 rounded-md bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] text-[#141821] text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <span>Portal</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface DisruptionsWorkspaceProps {
  activeCityId: string;
  userCoords: [number, number] | null;
  onRequestLocate: () => void;
  onSelectSystem: (systemId: string) => void;
  onSelectCity: (cityId: string) => void;
  onOpenBooking: (cityId?: string, systemId?: string) => void;
}

export const DisruptionsWorkspace: React.FC<DisruptionsWorkspaceProps> = ({
  activeCityId,
  userCoords,
  onRequestLocate,
  onSelectSystem,
  onSelectCity,
  onOpenBooking,
}) => (
  <div className="min-h-screen bg-[#F8F7F4] text-[#141821] pb-20 lg:pb-12">
    <WorkspaceHeader
      kicker="Sample Service Advisories & IST Vehicle Projections"
      title="Disruptions & Alerts"
      subtitle="Review sample engineering & operational advisories, IST timetable vehicle projections on OpenStreetMap, and official agency links across Indian transit networks."
      icon={AlertTriangle}
    />
    <div className="py-6">
      <RealTimeNetworkStatus
        activeCityId={activeCityId}
        userCoords={userCoords}
        onRequestLocate={onRequestLocate}
        onSelectSystem={onSelectSystem}
        onSelectCity={onSelectCity}
        onOpenBooking={onOpenBooking}
      />
    </div>
  </div>
);

interface PinnedPlace {
  id: string;
  label: string;
  address: string;
  cityId: string;
  category: 'home' | 'work' | 'airport' | 'rail' | 'custom';
}

const PINNED_PLACES_KEY = 'transitgo_pinned_places_v1';

interface SavedPlacesWorkspaceProps {
  activeCityId: string;
  selectedCityId: string | null;
  userCoords: [number, number] | null;
  onChangeCity: (cityId: string) => void;
  onSelectCity: (cityId: string | null) => void;
  onSelectSystem: (systemId: string) => void;
  onOpenMapCity: (cityId: string) => void;
  onOpenBooking: (cityId?: string, systemId?: string) => void;
  onPlanToPlace: (cityId: string, originName: string, destinationName: string) => void;
}

export const SavedPlacesWorkspace: React.FC<SavedPlacesWorkspaceProps> = ({
  activeCityId,
  selectedCityId,
  userCoords,
  onChangeCity,
  onSelectCity,
  onSelectSystem,
  onOpenMapCity,
  onOpenBooking,
  onPlanToPlace,
}) => {
  const { cities, stations, systems } = useTransitData();
  const [subTab, setSubTab] = useState<'pinned' | 'planner' | 'cities' | 'analytics'>(
    selectedCityId ? 'cities' : 'pinned'
  );
  const [customPlaces, setCustomPlaces] = useState<PinnedPlace[]>(() => {
    try {
      const raw = localStorage.getItem(PINNED_PLACES_KEY);
      if (raw) return JSON.parse(raw) as PinnedPlace[];
    } catch {
      // ignore
    }
    return [];
  });
  const [newLabel, setNewLabel] = useState('');
  const [newAddress, setNewAddress] = useState('');

  useEffect(() => {
    if (selectedCityId) {
      setSubTab('cities');
    }
  }, [selectedCityId]);

  useEffect(() => {
    try {
      localStorage.setItem(PINNED_PLACES_KEY, JSON.stringify(customPlaces));
    } catch {
      // ignore
    }
  }, [customPlaces]);

  const activeCity = cities.find((c) => c.id === activeCityId) ?? cities[0];
  const cityStations = stations.filter((s) => s.cityId === activeCity.id);
  const shortCity = activeCity.name.replace(' (NCR)', '').replace(' (MMR)', '');

  const defaultPlaces: PinnedPlace[] = [
    {
      id: `def-home-${activeCity.id}`,
      label: 'Home',
      address: `${shortCity} Residential Hub`,
      cityId: activeCity.id,
      category: 'home',
    },
    {
      id: `def-work-${activeCity.id}`,
      label: 'Work (Downtown)',
      address: cityStations[0]?.name || `${shortCity} Central Business District`,
      cityId: activeCity.id,
      category: 'work',
    },
    {
      id: `def-rail-${activeCity.id}`,
      label: 'Main Rail Junction',
      address: cityStations[1]?.name || `${shortCity} Railway Junction`,
      cityId: activeCity.id,
      category: 'rail',
    },
    {
      id: `def-airport-${activeCity.id}`,
      label: `${shortCity} Airport Terminal`,
      address: `Express Metro / Airport Shuttle Link`,
      cityId: activeCity.id,
      category: 'airport',
    },
  ];

  const handleAddCustomPlace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    const item: PinnedPlace = {
      id: `pin-${Date.now()}`,
      label: newLabel.trim(),
      address: newAddress.trim() || `${shortCity} Transit Stop`,
      cityId: activeCity.id,
      category: 'custom',
    };
    setCustomPlaces((prev) => [item, ...prev].slice(0, 12));
    setNewLabel('');
    setNewAddress('');
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#141821] pb-20 lg:pb-12">
      <WorkspaceHeader
        kicker={`Saved Destinations · ${cities.length} City Profiles · Future Pipeline`}
        title="Saved Places & Travel Planner"
        subtitle={`Launch one-tap multi-modal routes to pinned hubs, plan multi-day stays within walking distance of metro stations, or browse all ${cities.length} Indian city profiles.`}
        icon={Bookmark}
        rightSlot={
          <div className="flex items-center gap-1 p-1 bg-[#F3F1EC] border border-[#E2E0DA] rounded-lg overflow-x-auto max-w-full self-start sm:self-auto">
            {(
              [
                { id: 'pinned', label: 'Pinned Places' },
                { id: 'planner', label: 'Stays & Trips' },
                { id: 'cities', label: `${cities.length} Cities & Pipeline` },
                { id: 'analytics', label: 'Analytics' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  subTab === tab.id
                    ? 'bg-[#1D4ED8] text-white font-semibold'
                    : 'text-[#525866] hover:text-[#141821]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
      />

      <div className={subTab === 'pinned' ? 'p-4 sm:p-6' : 'py-6'}>
        {subTab === 'pinned' ? (
          <div className="space-y-6 max-w-6xl">
            {/* Quick Add Pinned Place Form */}
            <form
              onSubmit={handleAddCustomPlace}
              className="bg-white border border-[#E2E0DA] rounded-lg p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-4">
                <label className="block text-xs text-[#525866] mb-1">Pin Label</label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. Tech Park, University, Gym"
                  className="w-full min-h-[40px] px-3 bg-[#F8F7F4] border border-[#E2E0DA] focus:border-[#1D4ED8] rounded-md text-xs text-[#141821] placeholder:text-[#6B7280] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs text-[#525866] mb-1">
                  Nearest Station / Address ({shortCity})
                </label>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="e.g. Indiranagar Metro Gate 2"
                  className="w-full min-h-[40px] px-3 bg-[#F8F7F4] border border-[#E2E0DA] focus:border-[#1D4ED8] rounded-md text-xs text-[#141821] placeholder:text-[#6B7280] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  className="w-full min-h-[40px] px-4 py-2 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Pin Destination</span>
                </button>
              </div>
            </form>

            {/* Pinned Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[...customPlaces, ...defaultPlaces].map((place) => {
                const Icon =
                  place.category === 'home'
                    ? Home
                    : place.category === 'work'
                    ? Briefcase
                    : place.category === 'airport'
                    ? Plane
                    : place.category === 'rail'
                    ? Train
                    : MapPin;

                return (
                  <div
                    key={place.id}
                    className="bg-white border border-[#E2E0DA] hover:border-[#1D4ED8] rounded-lg p-4 flex flex-col justify-between space-y-4 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-9 h-9 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1D4ED8]">
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </div>
                        {place.category === 'custom' && (
                          <button
                            type="button"
                            onClick={() =>
                              setCustomPlaces((prev) => prev.filter((p) => p.id !== place.id))
                            }
                            aria-label={`Delete ${place.label}`}
                            className="p-1.5 text-[#6B7280] hover:text-[#B91C1C] rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div>
                        <h3 className="text-sm font-serif font-semibold text-[#141821]">
                          {place.label}
                        </h3>
                        <p className="text-xs text-[#525866] mt-0.5 line-clamp-2">
                          {place.address}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const defaultOrigin =
                          cityStations[0]?.name &&
                          !place.address.toLowerCase().includes(cityStations[0].name.toLowerCase())
                            ? cityStations[0].name
                            : cityStations[1]?.name || `${shortCity} Central`;
                        onPlanToPlace(place.cityId, defaultOrigin, place.address || place.label);
                      }}
                      className="w-full min-h-[38px] px-3 py-2 rounded-md bg-[#F8F7F4] hover:bg-[#1D4ED8] text-[#141821] hover:text-white border border-[#E2E0DA] hover:border-[#1D4ED8] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Route Here →</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Major Interchange Stations in Active City */}
            {cityStations.length > 0 && (
              <div className="bg-white border border-[#E2E0DA] rounded-lg p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#1D4ED8]">
                      1-Tap Station Routing · {shortCity}
                    </div>
                    <h3 className="text-base font-serif font-semibold text-[#141821]">
                      Major Interchange Hubs in {shortCity}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenMapCity(activeCity.id)}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Inspect on Map →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {cityStations.map((st, idx) => {
                    const originStation =
                      cityStations[(idx + 1) % cityStations.length]?.name || `${shortCity} Central`;
                    return (
                      <div
                        key={st.id}
                        className="p-3.5 rounded-lg bg-[#F8F7F4] border border-[#E2E0DA] flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#141821]">{st.name}</span>
                            {st.isInterchange && (
                              <span className="text-[10px] font-mono text-[#0F766E] shrink-0">
                                Interchange
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#525866] mt-1 line-clamp-2">
                            {st.interchangeModes.join(' · ')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onPlanToPlace(activeCity.id, originStation, st.name)}
                          className="w-full py-1.5 px-2.5 rounded bg-white hover:bg-[#1D4ED8] text-[#141821] hover:text-white border border-[#E2E0DA] hover:border-[#1D4ED8] text-[11px] font-medium transition-colors text-center"
                        >
                          Route from {originStation} →
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* All 15 Indexed Indian Transit Cities Quick Switcher */}
            <div className="bg-white border border-[#E2E0DA] rounded-lg p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#525866]">
                    National Network Coverage
                  </div>
                  <h3 className="text-base font-serif font-semibold text-[#141821]">
                    Switch Active Transit City ({cities.length} Cities)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('cities')}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  Open Full {cities.length}-City Directory →
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {cities.map((c) => {
                  const isCurrent = c.id === activeCity.id;
                  const citySys = systems.filter(
                    (s) =>
                      s.cityId === c.id &&
                      (s.status === 'Operational' || s.status === 'Partially Operational')
                  );
                  const opKm = citySys.reduce((acc, s) => acc + s.operationalLengthKm, 0);
                  const hasSuburban = citySys.some(
                    (s) => s.modeId === 'suburban-rail' && s.operationalLengthKm > 0
                  );
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChangeCity(c.id)}
                      className={`p-2.5 rounded-md border text-left transition-colors ${
                        isCurrent
                          ? 'bg-[#EFF6FF] border-[#1D4ED8]'
                          : 'bg-[#F8F7F4] border-[#E2E0DA] hover:border-[#141821]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#141821] truncate">{c.name}</div>
                      <div className="text-[10px] font-mono text-[#525866] mt-0.5 tabular-nums">
                        {opKm > 0 ? `${opKm.toFixed(1)} km` : 'Urban Bus'}
                        {hasSuburban ? ' (incl. sub.)' : ''}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <>
            {subTab === 'planner' && (
              <TripPlannerView
                activeCityId={activeCityId}
                userCoords={userCoords}
                onChangeCity={onChangeCity}
                onOpenBooking={onOpenBooking}
              />
            )}
            {subTab === 'cities' && (
              <CitiesDirectoryView
                selectedCityId={selectedCityId}
                onSelectCity={onSelectCity}
                onSelectSystem={onSelectSystem}
                onOpenMapCity={onOpenMapCity}
              />
            )}
            {subTab === 'analytics' && (
              <AnalyticsTechExpansionView
                onSelectCity={(id) => {
                  onSelectCity(id);
                  setSubTab('cities');
                }}
                onSelectSystem={onSelectSystem}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};

interface SystemMapWorkspaceProps {
  mapCityId: string | null;
  mapStationId: string | null;
  userCoords: [number, number] | null;
  onRequestLocate: () => void;
  onSelectCityProfile: (cityId: string) => void;
  onSelectSystemProfile: (systemId: string) => void;
  onOpenBooking: (cityId?: string, systemId?: string) => void;
}

export const SystemMapWorkspace: React.FC<SystemMapWorkspaceProps> = ({
  mapCityId,
  mapStationId,
  userCoords,
  onRequestLocate,
  onSelectCityProfile,
  onSelectSystemProfile,
  onOpenBooking,
}) => {
  const { cities } = useTransitData();
  return (
  <div className="min-h-screen bg-[#F8F7F4] text-[#141821] pb-20 lg:pb-12">
    <WorkspaceHeader
      kicker="OpenStreetMap · OpenRailwayMap · Station Accessibility Audits"
      title="National System Map"
      subtitle={`Inspect full corridor alignments across all ${cities.length} Indian transit cities, toggle OpenRailwayMap track layers, and log live elevator/escalator/crowd station audits.`}
      icon={MapIcon}
    />
    <div className="py-6">
      <InteractiveMapView
        key={`${mapCityId ?? 'india'}-${mapStationId ?? 'none'}`}
        initialCityId={mapCityId}
        initialStationId={mapStationId}
        userCoords={userCoords}
        onRequestLocate={onRequestLocate}
        onSelectCityProfile={onSelectCityProfile}
        onSelectSystemProfile={onSelectSystemProfile}
        onOpenBooking={onOpenBooking}
      />
    </div>
  </div>
  );
};

interface SettingsWorkspaceProps {
  onSelectCity: (cityId: string) => void;
}

interface FreeLiveStackStatus {
  costInr: number;
  generatedAtIst: string;
  services: {
    id: string;
    name: string;
    active: boolean;
    requiresKey: boolean;
    statusLabel: string;
  }[];
}

export const SettingsWorkspace: React.FC<SettingsWorkspaceProps> = ({ onSelectCity }) => {
  const { lang, setLang, languages } = useLanguage();
  const isStaticMode = isStaticPagesDeployment();
  const [showRegistry, setShowRegistry] = useState(false);
  const [gatewayStatus, setGatewayStatus] = useState<GatewayStatusResponse | null>(null);
  const [freeLiveStatus, setFreeLiveStatus] = useState<FreeLiveStackStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/unified/gateway-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: GatewayStatusResponse | null) => {
        if (!cancelled && body) setGatewayStatus(body);
      })
      .catch(() => {
        // non-blocking
      });

    fetch('/api/free-live/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: FreeLiveStackStatus | null) => {
        if (!cancelled && body) setFreeLiveStatus(body);
      })
      .catch(() => {
        // non-blocking
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#141821] pb-20 lg:pb-12">
      <WorkspaceHeader
        kicker={
          isStaticMode
            ? 'Commuter Preferences · Static Zero-Key Build · Offline Datasets'
            : 'Commuter Preferences · ₹0 Open Live Stack · Unified API Gateway'
        }
        title="Settings & Transit Engine Status"
        subtitle={
          isStaticMode
            ? 'Configure regional Indian display language, inspect the static client-side engines (zero embedded API keys), install the offline PWA, and export GeoJSON / CSV datasets.'
            : 'Configure regional Indian display language, inspect ₹0 open transit services & connected adapters, install the offline PWA, and export GeoJSON / CSV datasets.'
        }
        icon={Settings}
      />

      <div className="p-4 sm:p-6 max-w-5xl space-y-5">
        {/* Read-Only ₹0 Free Open Transit Live Stack */}
        <div className="bg-white border border-[#E2E0DA] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-mono uppercase text-[#0F766E]">
                <Globe className="w-4 h-4" aria-hidden="true" />
                <span>₹0 Free Zero-Key Open Transit Stack</span>
              </div>
              <h2 className="text-base font-serif font-semibold text-[#141821] mt-1">
                100% Free Maps, Geocoding &amp; Street Routing — Zero API Keys
              </h2>
              <p className="text-xs text-[#525866] mt-0.5">
                {isStaticMode
                  ? 'This static GitHub Pages build runs 100% client-side in your browser with curated 2026 reference datasets and zero embedded API keys. OpenStreetMap tiles, Photon geocoding, and OSRM street geometry work directly without keys.'
                  : 'Every core mapping, geocoding, and street-routing feature works completely free out of the box using open OpenStreetMap, Photon, and OSRM services with no third-party API keys required.'}
              </p>
            </div>
            {freeLiveStatus && (
              <span className="text-xs font-mono font-medium text-[#0F766E] tabular-nums">
                ₹0 / mo · Zero Keys · {freeLiveStatus.generatedAtIst} IST
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(freeLiveStatus?.services ?? []).map((svc) => (
              <div
                key={svc.id}
                className="bg-[#F8F7F4] border border-[#E2E0DA] rounded-md p-3.5 space-y-1.5"
              >
                <div className="text-xs font-semibold text-[#141821]">{svc.name}</div>
                <div className="text-[11px] font-mono text-[#0F766E] font-medium">
                  {svc.statusLabel}
                </div>
                <div className="text-[10px] font-mono text-[#6B7280]">
                  Zero-key open service · Active out of the box
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Read-Only Built-In Ticketing & Rail Control Engine + Future Milestone Note */}
        <div className="bg-white border border-[#E2E0DA] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-mono uppercase text-[#1D4ED8]">
                <Server className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isStaticMode
                    ? 'Static Client-Side Reference & Simulation Engine'
                    : 'Built-In Unified Transit & Rail Control Engine'}
                </span>
              </div>
              <h2 className="text-base font-serif font-semibold text-[#141821] mt-1">
                {isStaticMode
                  ? 'Fully Static Offline Mode (No Live AI or API Keys Embedded)'
                  : 'Active In-App Transit & Rail Engines'}
              </h2>
              <p className="text-xs text-[#525866] mt-0.5">
                {isStaticMode
                  ? 'Schedules, 103-train directory lookups, sample advisories, and local QR/PNR ticket vault run offline in browser storage using curated 2026 reference data — no server backend or AI API key is bundled.'
                  : 'Ticketing, seat availability, PNR tracking, and cancellations run natively inside TransitGo with zero paid keys. Direct B2B operator API keys are planned as a future milestone.'}
              </p>
            </div>
            {gatewayStatus && (
              <span className="text-xs font-mono font-medium text-[#0F766E] tabular-nums">
                {gatewayStatus.activeTicketsCount} active passes · {gatewayStatus.generatedAtIst} IST
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(gatewayStatus?.providers ?? []).map((provider) => (
              <div
                key={provider.id}
                className="bg-[#F8F7F4] border border-[#E2E0DA] rounded-md p-3.5 space-y-2"
              >
                <div className="text-xs font-semibold text-[#141821]">{provider.name}</div>
                <div className="text-[11px] font-mono text-[#0F766E] font-medium">
                  {provider.statusLabel}
                </div>
                <div className="text-[11px] text-[#525866]">
                  {provider.capabilities.join(' · ')}
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-[#E2E0DA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#525866]">
            <span>
              <strong className="text-[#141821]">Future Milestone:</strong> Direct B2B operator API keys (IRCTC PSP, ONDC Production BAP, and Regional GTFS-RT Feeds) will plug straight into the existing adapters when ready.
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Language Switcher Card */}
          <div className="bg-white border border-[#E2E0DA] rounded-lg p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono uppercase text-[#1D4ED8]">
              <Globe className="w-4 h-4" aria-hidden="true" />
              <span>Regional Indian Languages</span>
            </div>
            <h2 className="text-base font-serif font-semibold text-[#141821]">
              Interface Language
            </h2>
            <p className="text-xs text-[#525866]">
              Switch key TransitGo &amp; India Transit Atlas labels across 8 Indian languages.
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              {languages.map((item) => {
                const active = lang === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLang(item.code as SupportedLang)}
                    className={`min-h-[38px] px-3 py-2 rounded-md border text-xs font-medium flex items-center justify-between transition-colors ${
                      active
                        ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8] font-semibold'
                        : 'bg-[#F8F7F4] border-[#E2E0DA] text-[#525866] hover:text-[#141821] hover:border-[#C7C4BC]'
                    }`}
                  >
                    <span>{item.nativeLabel}</span>
                    {active && <Check className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Offline PWA & Commuter Profile */}
          <div className="bg-white border border-[#E2E0DA] rounded-lg p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-mono uppercase text-[#0F766E]">
                <BarChart3 className="w-4 h-4" aria-hidden="true" />
                <span>App Install &amp; Profile</span>
              </div>
              <div className="flex items-center gap-3 p-3 bg-[#F8F7F4] border border-[#E2E0DA] rounded-md">
                <div className="w-10 h-10 rounded-full bg-[#1D4ED8] text-white font-semibold text-sm flex items-center justify-center shrink-0">
                  AX
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#141821]">Alex</div>
                  <div className="text-xs text-[#525866]">
                    Unified NCMC Commuter · Local-first storage active
                  </div>
                </div>
              </div>
              <p className="text-xs text-[#525866] leading-relaxed">
                Install TransitGo as a standalone Progressive Web App with cached OpenStreetMap tiles and offline service advisories.
              </p>
            </div>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setShowRegistry((v) => !v)}
                className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] text-xs font-medium text-[#141821] inline-flex items-center gap-2 transition-colors"
              >
                <Database className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
                <span>
                  {showRegistry ? 'Hide Open Data Registry' : 'Open GeoJSON / CSV Registry'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {showRegistry && (
          <div className="pt-2">
            <ResearchHistoryRegistryView onSelectCity={onSelectCity} />
          </div>
        )}
      </div>
    </div>
  );
};
