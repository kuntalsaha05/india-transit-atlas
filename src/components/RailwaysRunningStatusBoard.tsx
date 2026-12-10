import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  Globe,
  RefreshCw,
  Search,
  Ticket,
  Train,
} from 'lucide-react';
import { useTransitData } from '../context/TransitDataContext';
import {
  RAILWAY_CATEGORY_ORDER,
  RAILWAY_ZONES,
  filterIndianRailways,
} from '../data/indianRailwaysCatalog';
import {
  PnrLookupResponse,
  RailAvailabilityResponse,
  TICKETS_UPDATED_EVENT,
  UnifiedIssuedTicket,
  getTomorrowIsoDate,
} from '../types/unifiedGateway';

interface RailStopItem {
  stationCode: string;
  stationName: string;
  scheduledTimeIst: string;
  distanceKm: number;
  predictedPlatform: string;
  haltMin: number;
  state: 'departed' | 'current' | 'upcoming';
}

interface RunningStatusResponse {
  foundInLiveSchedule: boolean;
  generatedAtIst: string;
  totalCatalog?: number;
  trainNumber: string;
  trainName?: string;
  trainType?: string;
  zone?: string;
  origin?: string;
  destination?: string;
  distanceKm?: number;
  durationLabel?: string;
  frequency?: string;
  routeHighlight?: string;
  faresInr?: { className: string; priceInr: number }[];
  utsAvailable?: boolean;
  delayMin?: number;
  statusLabel?: string;
  currentStopCode?: string;
  currentStopName?: string;
  nextStopName?: string;
  nextStopPlatform?: string;
  progressPct?: number;
  coachComposition?: string[];
  stops?: RailStopItem[];
  message?: string;
  ntesUrl: string;
  pnrUrl: string;
  irctcUrl?: string;
}

interface RailwaysRunningStatusBoardProps {
  initialTrainNumber?: string | null;
}

export const RailwaysRunningStatusBoard: React.FC<RailwaysRunningStatusBoardProps> = ({
  initialTrainNumber = null,
}) => {
  const { indianRailways } = useTransitData();

  const [selectedTrain, setSelectedTrain] = useState<string>(
    initialTrainNumber || '22436'
  );
  const [searchInput, setSearchInput] = useState<string>(
    initialTrainNumber || '22436'
  );
  const [directoryQuery, setDirectoryQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedZone, setSelectedZone] = useState<string>('ALL');

  const [pnrInput, setPnrInput] = useState<string>('');
  const [pnrLoading, setPnrLoading] = useState<boolean>(false);
  const [pnrError, setPnrError] = useState<string | null>(null);
  const [pnrResult, setPnrResult] = useState<PnrLookupResponse | null>(null);

  const [data, setData] = useState<RunningStatusResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // In-app seat availability & instant booking for currently tracked train
  const [availDate, setAvailDate] = useState<string>(getTomorrowIsoDate);
  const [availData, setAvailData] = useState<RailAvailabilityResponse | null>(null);
  const [availLoading, setAvailLoading] = useState<boolean>(false);
  const [selectedClassName, setSelectedClassName] = useState<string>('');
  const [quickBookBusy, setQuickBookBusy] = useState<boolean>(false);
  const [quickBookTicket, setQuickBookTicket] = useState<UnifiedIssuedTicket | null>(null);
  const [quickBookError, setQuickBookError] = useState<string | null>(null);

  const [liveLookupLoading, setLiveLookupLoading] = useState<boolean>(false);
  const [liveLookupText, setLiveLookupText] = useState<string | null>(null);
  const [liveLookupError, setLiveLookupError] = useState<string | null>(null);

  useEffect(() => {
    if (initialTrainNumber) {
      setSelectedTrain(initialTrainNumber);
      setSearchInput(initialTrainNumber);
    }
  }, [initialTrainNumber]);

  const availableCategories = useMemo(
    () =>
      RAILWAY_CATEGORY_ORDER.filter((cat) =>
        indianRailways.some((t) => t.trainType === cat)
      ),
    [indianRailways]
  );

  const availableZones = useMemo(
    () =>
      RAILWAY_ZONES.filter((z) =>
        indianRailways.some((t) => (t.zone ?? '').toUpperCase() === z.code)
      ),
    [indianRailways]
  );

  const filteredDirectory = useMemo(
    () =>
      filterIndianRailways(indianRailways, {
        query: directoryQuery,
        category: selectedCategory,
        zone: selectedZone,
      }),
    [indianRailways, directoryQuery, selectedCategory, selectedZone]
  );

  const fetchRunningStatus = useCallback(async (trainNo: string) => {
    const cleaned = trainNo.trim().toUpperCase();
    if (!cleaned) return;
    setLoading(true);
    setErrorMsg(null);
    setLiveLookupText(null);
    setLiveLookupError(null);
    setQuickBookTicket(null);
    setQuickBookError(null);
    try {
      const res = await fetch(
        `/api/railways/running-status?trainNumber=${encodeURIComponent(cleaned)}`
      );
      const body = (await res.json()) as RunningStatusResponse & { error?: string };
      if (!res.ok) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setData(body);
      if (body.faresInr && body.faresInr.length > 0) {
        setSelectedClassName(body.faresInr[0].className);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to fetch Indian Railways schedule.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRunningStatus(selectedTrain);
  }, [selectedTrain, fetchRunningStatus]);

  // Fetch seat availability via Unified API whenever tracked train or date changes
  useEffect(() => {
    if (!data?.foundInLiveSchedule || !data.trainNumber) {
      setAvailData(null);
      return;
    }
    let cancelled = false;
    const loadAvail = async () => {
      setAvailLoading(true);
      try {
        const res = await fetch(
          `/api/unified/railways/availability?trainNumber=${encodeURIComponent(
            data.trainNumber
          )}&date=${encodeURIComponent(availDate)}`
        );
        const body = (await res.json()) as RailAvailabilityResponse & { error?: string };
        if (res.ok && !cancelled) {
          setAvailData(body);
        }
      } catch {
        // non-blocking
      } finally {
        if (!cancelled) setAvailLoading(false);
      }
    };
    loadAvail();
    return () => {
      cancelled = true;
    };
  }, [data?.foundInLiveSchedule, data?.trainNumber, availDate]);

  const handleTrainSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchInput.trim().toUpperCase();
    if (!/^[A-Z0-9-]{2,12}$/.test(cleaned)) {
      setErrorMsg(
        'Enter a valid 5-digit Indian Railways train number (e.g. 22436, 12622, 52451) or RRTS-01.'
      );
      return;
    }
    setSelectedTrain(cleaned);
  };

  const handleLiveLookup = async (trainNo: string) => {
    setLiveLookupLoading(true);
    setLiveLookupError(null);
    try {
      const res = await fetch('/api/railways/live-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trainNumber: trainNo }),
      });
      const body = (await res.json()) as { summary?: string; error?: string };
      if (!res.ok) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setLiveLookupText(body.summary || 'No schedule summary returned.');
    } catch (err) {
      setLiveLookupError(
        err instanceof Error ? err.message : 'Unable to query live Indian Railways status.'
      );
    } finally {
      setLiveLookupLoading(false);
    }
  };

  const runPnrLookup = useCallback(async (rawPnr: string) => {
    const digitsOnly = rawPnr.replace(/\D/g, '');
    if (digitsOnly.length !== 10) {
      setPnrError('PNR must be exactly 10 digits (e.g. 2418905632).');
      setPnrResult(null);
      return;
    }
    setPnrInput(digitsOnly);
    setPnrLoading(true);
    setPnrError(null);
    try {
      const res = await fetch(`/api/unified/railways/pnr/${encodeURIComponent(digitsOnly)}`);
      const body = (await res.json()) as PnrLookupResponse & { error?: string };
      if (!res.ok) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setPnrResult(body);
    } catch (err) {
      setPnrError(err instanceof Error ? err.message : 'Unable to lookup PNR status.');
      setPnrResult(null);
    } finally {
      setPnrLoading(false);
    }
  }, []);

  const handlePnrCheck = (e: React.FormEvent) => {
    e.preventDefault();
    runPnrLookup(pnrInput);
  };

  const handleQuickBookInApp = async () => {
    if (!data?.foundInLiveSchedule || !data.trainNumber) return;
    setQuickBookBusy(true);
    setQuickBookError(null);
    try {
      const chosenClass =
        selectedClassName || data.faresInr?.[0]?.className || 'AC Chair Car (CC)';
      const res = await fetch('/api/unified/tickets/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'railways',
          cityId: 'delhi',
          systemName: `Indian Railways · ${data.trainType || 'Express'}`,
          origin: data.origin || 'Origin',
          destination: data.destination || 'Destination',
          passengers: 1,
          passengerName: 'Alex',
          paymentMethod: 'UPI AutoPay · In-App Rail Control',
          trainNumber: data.trainNumber,
          coachClass: chosenClass,
          travelDate: availDate,
        }),
      });
      const body = (await res.json()) as {
        ticket?: UnifiedIssuedTicket;
        error?: string;
      };
      if (!res.ok || !body.ticket) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setQuickBookTicket(body.ticket);
      window.dispatchEvent(new Event(TICKETS_UPDATED_EVENT));
      if (body.ticket.pnrNumber) {
        runPnrLookup(body.ticket.pnrNumber);
      }
    } catch (err) {
      setQuickBookError(err instanceof Error ? err.message : 'Unable to book train in-app.');
    } finally {
      setQuickBookBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Main Tracker & PNR Card */}
      <div className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden text-slate-100">
        {/* Header Bar */}
        <div className="px-5 py-4 bg-[#0F172A] border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-amber-400">
              All-India Rail Directory ({indianRailways.length} Featured Trains · 18 Zones) · Running Status &amp; Fares
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-white mt-0.5">
              Indian Railways Live Tracker, Coach Rake &amp; PNR Lookup
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleTrainSearch} className="flex items-center gap-1.5">
              <div className="flex items-center bg-[#1E293B] border border-slate-700 focus-within:border-sky-500 rounded-lg px-2.5 min-h-[40px]">
                <Search className="w-3.5 h-3.5 text-slate-400 mr-1.5 shrink-0" aria-hidden="true" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  maxLength={12}
                  aria-label="Enter any 5-digit train number"
                  placeholder="Train # (e.g. 12622)"
                  className="w-36 sm:w-40 text-xs font-mono text-white placeholder:text-slate-500 bg-transparent focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="min-h-[40px] px-3.5 py-2 text-xs font-bold text-slate-950 bg-[#0EA5E9] hover:bg-[#0284C7] rounded-lg transition-colors whitespace-nowrap"
              >
                Track Train
              </button>
            </form>

            <button
              type="button"
              onClick={() => fetchRunningStatus(selectedTrain)}
              disabled={loading}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-100 bg-[#1E293B] hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh IST</span>
            </button>
          </div>
        </div>

        {/* Category Tabs + Zone Filter + Station/Train Search */}
        <div className="px-5 py-3.5 border-b border-slate-800 bg-[#0B1120] space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-1 min-w-0 bg-[#111827] border border-slate-800 focus-within:border-sky-500 rounded-lg px-3 min-h-[40px]">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <input
                type="text"
                value={directoryQuery}
                onChange={(e) => setDirectoryQuery(e.target.value)}
                placeholder="Filter catalog by train #, name, city, or station code (e.g. NDLS, CSMT, HWH, MAS, SBC, PUNE, Vande Bharat)..."
                aria-label="Filter Indian Railways directory"
                className="w-full text-xs text-white placeholder:text-slate-500 bg-transparent focus:outline-none"
              />
              {directoryQuery && (
                <button
                  type="button"
                  onClick={() => setDirectoryQuery('')}
                  className="text-[11px] font-mono text-slate-400 hover:text-white shrink-0"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5 bg-[#111827] border border-slate-800 rounded-lg px-2.5 min-h-[40px]">
                <Filter className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                <select
                  value={selectedZone}
                  onChange={(e) => setSelectedZone(e.target.value)}
                  aria-label="Filter by Indian Railways zone"
                  className="text-xs text-slate-200 bg-transparent focus:outline-none"
                >
                  <option value="ALL" className="bg-[#0F172A]">
                    All Zones ({availableZones.length})
                  </option>
                  {availableZones.map((z) => (
                    <option key={z.code} value={z.code} className="bg-[#0F172A]">
                      {z.code} · {z.name}
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-xs font-mono text-slate-400 tabular-nums whitespace-nowrap">
                {filteredDirectory.length} trains
              </span>
            </div>
          </div>

          {/* Train Category Horizontal Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto dark-scroll pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`min-h-[34px] px-3 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === 'ALL'
                  ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                  : 'bg-[#111827] text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              All Categories ({indianRailways.length})
            </button>
            {availableCategories.map((cat) => {
              const count = indianRailways.filter((t) => t.trainType === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[34px] px-3 py-1 text-xs rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat
                      ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                      : 'bg-[#111827] text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>

          {/* Matching Train Selector Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[220px] overflow-y-auto dark-scroll pr-1">
            {filteredDirectory.length === 0 ? (
              <div className="col-span-full py-4 text-center text-xs text-slate-400">
                No trains matched your filter. Try clearing the search box or switching zones.
              </div>
            ) : (
              filteredDirectory.map((train) => {
                const isSelected = selectedTrain === train.trainNumber;
                const lowestFare = train.faresInr.reduce(
                  (min, f) => (f.priceInr < min ? f.priceInr : min),
                  train.faresInr[0]?.priceInr ?? 0
                );
                return (
                  <button
                    key={train.id}
                    type="button"
                    onClick={() => {
                      setSelectedTrain(train.trainNumber);
                      setSearchInput(train.trainNumber);
                    }}
                    className={`p-2.5 text-left rounded-lg border transition-colors flex flex-col justify-between gap-1 ${
                      isSelected
                        ? 'bg-sky-500/15 border-sky-400/80 text-white'
                        : 'bg-[#111827] border-slate-800 text-slate-300 hover:bg-[#1E293B] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-sky-400 font-semibold">
                        #{train.trainNumber} · {train.zone || 'IR'}
                      </span>
                      <span className="text-slate-400 truncate">{train.trainType}</span>
                    </div>
                    <div className="text-xs font-semibold text-white truncate">
                      {train.trainName}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
                      <span className="truncate">
                        {train.fromCode || train.fromStation} → {train.toCode || train.toStation}
                      </span>
                      <span className="text-teal-400 shrink-0">
                        {train.durationLabel} · ₹{lowestFare}+
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Columns: Running Status, Fares & Coach Rake */}
          <div className="lg:col-span-8 space-y-5">
            {errorMsg && (
              <div className="p-3 bg-red-950/50 border border-red-800/70 rounded-lg text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            {data && !data.foundInLiveSchedule && (
              <div className="p-4 bg-[#1E293B] border border-slate-700 rounded-lg space-y-3">
                <p className="text-sm font-semibold text-white">
                  Train #{data.trainNumber} — Official NTES &amp; Live Web Lookup
                </p>
                <p className="text-xs text-slate-300 leading-relaxed">{data.message}</p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={data.ntesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-[#0EA5E9] hover:bg-[#0284C7] rounded-lg transition-colors"
                  >
                    <span>Open Official Indian Railways NTES</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleLiveLookup(data.trainNumber)}
                    disabled={liveLookupLoading}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-slate-800 border border-slate-600 rounded-lg transition-colors"
                  >
                    <Globe className={`w-3.5 h-3.5 text-teal-400 ${liveLookupLoading ? 'animate-spin' : ''}`} />
                    <span>{liveLookupLoading ? 'Looking up train...' : 'Lookup Train Details'}</span>
                  </button>
                </div>
                {liveLookupError && (
                  <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded-md p-2.5">
                    {liveLookupError}
                  </p>
                )}
                {liveLookupText && (
                  <div className="p-3 bg-[#0F172A] border border-slate-700 rounded-lg text-xs text-slate-200 whitespace-pre-line leading-relaxed">
                    {liveLookupText}
                  </div>
                )}
              </div>
            )}

            {data && data.foundInLiveSchedule && (
              <>
                {/* Train Summary Banner */}
                <div className="p-4 bg-[#1E293B] border border-slate-700/80 rounded-xl space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
                        <Train className="w-4 h-4 text-amber-400" aria-hidden="true" />
                        <span className="font-semibold text-white">#{data.trainNumber}</span>
                        <span>· {data.trainType}</span>
                        <span>· {data.zone}</span>
                      </div>
                      <h3 className="text-lg font-bold text-white mt-1">{data.trainName}</h3>
                      <p className="text-xs text-slate-300 mt-0.5">
                        {data.origin} → {data.destination}
                        {data.distanceKm ? ` · ${data.distanceKm} km · ${data.durationLabel}` : ''}
                        {data.frequency ? ` · ${data.frequency}` : ''}
                      </p>
                      {data.routeHighlight && (
                        <p className="text-[11px] text-sky-300 mt-1">{data.routeHighlight}</p>
                      )}
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-teal-400">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{data.statusLabel}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
                        IST Snapshot: {data.generatedAtIst} · Next: {data.nextStopName} (
                        {data.nextStopPlatform})
                      </div>
                    </div>
                  </div>

                  {/* Class-wise Live Seat Availability & Instant In-App Booking */}
                  {data.faresInr && data.faresInr.length > 0 && (
                    <div className="pt-3 border-t border-slate-700/70 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-white">
                          Live Seat Availability &amp; In-App Booking
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="date"
                            value={availDate}
                            onChange={(e) => setAvailDate(e.target.value)}
                            aria-label="Journey date for seat availability"
                            className="min-h-[34px] px-2.5 py-1 bg-[#0F172A] border border-slate-700 rounded-md text-[11px] font-mono text-white focus:border-sky-500 focus:outline-none"
                          />
                          <span className="text-[11px] font-mono text-slate-400">
                            {availLoading
                              ? 'Syncing...'
                              : availData?.providerMode === 'live-partner'
                              ? 'Live API'
                              : 'Built-in Sandbox'}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {data.faresInr.map((fare) => {
                          const liveCls = availData?.classes.find(
                            (c) => c.className === fare.className
                          );
                          const isSelected = selectedClassName === fare.className;
                          const statusStr = liveCls?.availabilityStatus || 'Checking...';
                          const isOpen =
                            statusStr.startsWith('AVAILABLE') ||
                            statusStr.startsWith('OPEN') ||
                            statusStr.startsWith('LIVE');
                          return (
                            <button
                              key={fare.className}
                              type="button"
                              onClick={() => setSelectedClassName(fare.className)}
                              className={`p-2.5 rounded-lg border text-left transition-colors ${
                                isSelected
                                  ? 'bg-sky-500/15 border-sky-400'
                                  : 'bg-[#0F172A] border-slate-700 hover:border-slate-500'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-xs font-mono">
                                <span className="text-slate-300 truncate">{fare.className}</span>
                                <span className="font-bold text-white tabular-nums">
                                  ₹{(liveCls?.fareBreakdown.totalInr ?? fare.priceInr).toLocaleString('en-IN')}
                                </span>
                              </div>
                              <div
                                className={`text-[11px] font-mono mt-1 ${
                                  isOpen ? 'text-teal-400' : 'text-amber-300'
                                }`}
                              >
                                {statusStr}
                                {liveCls ? ` · ${liveCls.confirmProbabilityPct}%` : ''}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] text-slate-400">
                          {data.utsAvailable
                            ? 'Reserved classes & UTS unreserved supported · Issued directly into Tickets & Wallet'
                            : 'Instant 10-digit PNR & coach/berth issued directly into Tickets & Wallet'}
                        </div>
                        <button
                          type="button"
                          disabled={quickBookBusy}
                          onClick={handleQuickBookInApp}
                          className="min-h-[38px] px-4 py-2 rounded-lg bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-60 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Ticket className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {quickBookBusy
                              ? 'Confirming PNR...'
                              : `Book ${selectedClassName || data.faresInr[0].className} In-App`}
                          </span>
                        </button>
                      </div>

                      {quickBookError && (
                        <div className="p-2.5 bg-rose-950/50 border border-rose-800/70 rounded-lg text-xs text-rose-200">
                          {quickBookError}
                        </div>
                      )}

                      {quickBookTicket && (
                        <div className="p-3 bg-teal-950/40 border border-teal-500/50 rounded-lg text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-teal-300 font-semibold">
                            <span>
                              Booked In-App · PNR {quickBookTicket.pnrNumber} · {quickBookTicket.coachBerth}
                            </span>
                            <span>₹{quickBookTicket.fareBreakdown.totalInr.toLocaleString('en-IN')}</span>
                          </div>
                          <div className="text-[11px] text-slate-300">
                            Ticket ID {quickBookTicket.id} saved to Tickets &amp; Wallet and loaded in the PNR inspector on the right.
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Route Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-400 tabular-nums">
                    <span>
                      Corridor Position: <strong className="text-white">{data.currentStopName}</strong> (
                      {data.currentStopCode})
                    </span>
                    <span className="text-sky-300">{data.progressPct}% traversed</span>
                  </div>
                  <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-500 transition-all duration-300"
                      style={{ width: `${data.progressPct ?? 35}%` }}
                    />
                  </div>
                </div>

                {/* Stop-by-Stop Predicted Platform Table */}
                {data.stops && data.stops.length > 0 && (
                  <div className="overflow-x-auto dark-scroll border border-slate-800 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-[#0B1120] border-b border-slate-800 text-[11px] font-mono uppercase text-slate-400">
                        <tr>
                          <th className="py-2.5 px-3">Station</th>
                          <th className="py-2.5 px-3">IST Time</th>
                          <th className="py-2.5 px-3">Predicted PF</th>
                          <th className="py-2.5 px-3">Dist / Halt</th>
                          <th className="py-2.5 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {data.stops.map((stop) => (
                          <tr
                            key={`${stop.stationCode}-${stop.distanceKm}`}
                            className={
                              stop.state === 'current' ? 'bg-sky-500/15' : 'bg-[#111827]'
                            }
                          >
                            <td className="py-2.5 px-3 font-medium text-white">
                              <span className="font-mono text-sky-400 mr-1.5">
                                {stop.stationCode}
                              </span>
                              <span>{stop.stationName}</span>
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-200">
                              {stop.scheduledTimeIst}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-semibold text-sky-300">
                              {stop.predictedPlatform}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">
                              {stop.distanceKm} km · {stop.haltMin > 0 ? `${stop.haltMin}m` : 'Term'}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px]">
                              {stop.state === 'departed' && (
                                <span className="text-slate-500">Departed</span>
                              )}
                              {stop.state === 'current' && (
                                <span className="font-semibold text-sky-300">At / Approaching</span>
                              )}
                              {stop.state === 'upcoming' && (
                                <span className="text-teal-400">Upcoming</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Coach Composition Rake Diagram */}
                {data.coachComposition && data.coachComposition.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">
                        Rake Coach Position (Engine → Tail)
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {data.coachComposition.length} units
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto dark-scroll pb-1">
                      {data.coachComposition.map((coach, idx) => {
                        const isExec =
                          coach.startsWith('EC') ||
                          coach.startsWith('H1') ||
                          coach.startsWith('FC') ||
                          coach.startsWith('PREM');
                        const isLoco =
                          idx === 0 &&
                          (coach.startsWith('WAP') ||
                            coach.startsWith('DTC') ||
                            coach.startsWith('ZDM') ||
                            coach.startsWith('LOCO'));
                        return (
                          <div
                            key={`${coach}-${idx}`}
                            className={`px-2.5 py-1.5 rounded-md border font-mono text-[11px] font-semibold whitespace-nowrap ${
                              isLoco
                                ? 'bg-sky-500 text-slate-950 border-sky-400'
                                : isExec
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                                : 'bg-[#1E293B] text-slate-200 border-slate-700'
                            }`}
                          >
                            {coach}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right 4 Columns: Unified In-App 10-Digit PNR Lookup & Quiet Portal Fallbacks */}
          <div className="lg:col-span-4 space-y-4 bg-[#0F172A] border border-slate-800 rounded-xl p-4">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-mono uppercase text-sky-400">
                <Ticket className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Unified In-App Rail PNR API</span>
              </div>
              <h3 className="text-base font-bold text-white">10-Digit PNR &amp; Chart Status</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Check berth, coach, and chart status right inside TransitGo for any ticket booked in-app (zero extra keys needed), or open the official Indian Railways PNR portal below.
              </p>
            </div>

            <form onSubmit={handlePnrCheck} className="space-y-2.5">
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={pnrInput}
                onChange={(e) => setPnrInput(e.target.value)}
                placeholder="Enter 10-digit PNR (e.g. 2418905632)"
                aria-label="Enter 10-digit PNR number"
                className="w-full min-h-[42px] px-3 bg-[#1E293B] border border-slate-700 focus:border-sky-500 rounded-lg text-sm font-mono tabular-nums text-white placeholder:text-slate-500 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={pnrLoading}
                  className="flex-1 min-h-[42px] px-4 py-2 text-xs font-bold text-slate-950 bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-60 rounded-lg transition-colors"
                >
                  {pnrLoading ? 'Checking PNR...' : 'Check PNR In-App'}
                </button>
                <button
                  type="button"
                  onClick={() => runPnrLookup('2418905632')}
                  className="min-h-[42px] px-3 py-2 text-[11px] font-mono font-semibold text-sky-300 bg-[#1E293B] hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  Sample PNR
                </button>
              </div>
            </form>

            {pnrError && (
              <div className="p-2.5 bg-rose-950/50 border border-rose-800/70 rounded-lg text-xs text-rose-200">
                {pnrError}
              </div>
            )}

            {pnrResult && pnrResult.found && (
              <div className="p-3.5 bg-[#111827] border border-teal-500/45 rounded-xl space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 font-mono">
                  <span className="text-teal-300 font-bold tabular-nums">
                    PNR {pnrResult.pnrNumber}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {pnrResult.source === 'live-partner-api' ? 'Live Partner API' : 'In-App Booking'}
                  </span>
                </div>

                <div>
                  <div className="font-bold text-white">
                    #{pnrResult.trainNumber} · {pnrResult.trainName}
                  </div>
                  <div className="text-slate-300 mt-0.5">
                    {pnrResult.origin} → {pnrResult.destination}
                  </div>
                </div>

                <div className="p-2.5 bg-[#0B1120] border border-slate-800 rounded-lg space-y-1 font-mono tabular-nums">
                  <div className="text-teal-400 font-semibold">{pnrResult.currentStatus}</div>
                  <div className="text-[11px] text-slate-300">
                    {pnrResult.chartStatus}
                    {pnrResult.boardingPlatform ? ` · Boarding ${pnrResult.boardingPlatform}` : ''}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {pnrResult.coachClass}
                    {pnrResult.travelDate ? ` · Date ${pnrResult.travelDate}` : ''}
                    {pnrResult.totalFareInr
                      ? ` · ₹${pnrResult.totalFareInr.toLocaleString('en-IN')}`
                      : ''}
                  </div>
                </div>

                {pnrResult.trainNumber && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTrain(pnrResult.trainNumber!);
                      setSearchInput(pnrResult.trainNumber!);
                    }}
                    className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-[#1E293B] hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-sky-300 transition-colors"
                  >
                    Track Train #{pnrResult.trainNumber} Live
                  </button>
                )}
              </div>
            )}

            {pnrResult && !pnrResult.found && (
              <div className="p-3 bg-[#1E293B] border border-slate-700 rounded-lg text-xs text-slate-200 space-y-2 leading-relaxed">
                <p>{pnrResult.message}</p>
                {pnrResult.sampleBookedPnr && (
                  <button
                    type="button"
                    onClick={() => runPnrLookup(pnrResult.sampleBookedPnr!)}
                    className="text-sky-300 font-mono text-[11px] hover:underline"
                  >
                    Try booked Vande Bharat PNR {pnrResult.sampleBookedPnr} →
                  </button>
                )}
              </div>
            )}

            {/* Quiet external fallback links */}
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="text-[11px] font-mono uppercase text-slate-500">
                External Operator Fallbacks
              </div>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="https://www.indianrail.gov.in/enquiry/PNR/PnrEnquiry.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] inline-flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-slate-300 bg-[#111827] hover:bg-[#1E293B] border border-slate-800 rounded-lg transition-colors"
                >
                  <span>IR PNR Web</span>
                  <ExternalLink className="w-3 h-3 text-slate-500" aria-hidden="true" />
                </a>
                <a
                  href="https://enquiry.indianrail.gov.in/mntes/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] inline-flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-slate-300 bg-[#111827] hover:bg-[#1E293B] border border-slate-800 rounded-lg transition-colors"
                >
                  <span>NTES Web</span>
                  <ExternalLink className="w-3 h-3 text-slate-500" aria-hidden="true" />
                </a>
                <a
                  href={data?.irctcUrl || 'https://www.irctc.co.in/nget/train-search'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] inline-flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-slate-300 bg-[#111827] hover:bg-[#1E293B] border border-slate-800 rounded-lg transition-colors"
                >
                  <span>IRCTC Web</span>
                  <ExternalLink className="w-3 h-3 text-slate-500" aria-hidden="true" />
                </a>
                <a
                  href="https://www.utsonmobile.indianrail.gov.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] inline-flex items-center justify-between px-2.5 py-1.5 text-[11px] font-medium text-slate-300 bg-[#111827] hover:bg-[#1E293B] border border-slate-800 rounded-lg transition-colors"
                >
                  <span>UTS Mobile</span>
                  <ExternalLink className="w-3 h-3 text-slate-500" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="flex items-start gap-2 text-[11px] text-slate-400 pt-1">
              <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" aria-hidden="true" />
              <span>
                Predicted platforms reflect standard Indian Railways timetable assignments; verify final platform announcements 30 min prior to departure.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
