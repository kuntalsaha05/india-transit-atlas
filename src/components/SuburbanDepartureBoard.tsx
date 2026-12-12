import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, RefreshCw, Train } from 'lucide-react';
import { useTransitData } from '../context/TransitDataContext';

interface DepartureRow {
  serviceCode: string;
  operator: string;
  corridor: string;
  serviceType:
    | 'Fast EMU'
    | 'Slow EMU'
    | 'AC Local'
    | 'Namo Bharat RRTS'
    | 'Airport Express'
    | 'Metro';
  originHub: string;
  destination: string;
  platform: string;
  headwayMin: number;
  coaches: string;
  crowd: 'Low' | 'Moderate' | 'High';
  etaMin: number;
  departureIst: string;
  status: string;
}

const BOARD_CITIES = [
  { id: 'mumbai', label: 'Mumbai Suburban & Aqua 3' },
  { id: 'delhi', label: 'Delhi Metro, RRTS & Airport Exp.' },
  { id: 'kolkata', label: 'Kolkata EMU & Metro' },
  { id: 'chennai', label: 'Chennai Suburban, MRTS & Metro' },
  { id: 'hyderabad', label: 'Hyderabad MMTS & Metro' },
  { id: 'bengaluru', label: 'Bengaluru Namma Metro' },
];

interface SuburbanDepartureBoardProps {
  activeCityId: string;
}

export const SuburbanDepartureBoard: React.FC<SuburbanDepartureBoardProps> = ({
  activeCityId,
}) => {
  const { cities, systems, lines } = useTransitData();
  const defaultBoardCity = BOARD_CITIES.some((c) => c.id === activeCityId)
    ? activeCityId
    : 'mumbai';
  const [boardCityId, setBoardCityId] = useState<string>(defaultBoardCity);
  const [departures, setDepartures] = useState<DepartureRow[]>([]);
  const [generatedAtIst, setGeneratedAtIst] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (BOARD_CITIES.some((c) => c.id === activeCityId)) {
      setBoardCityId(activeCityId);
    }
  }, [activeCityId]);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/gtfs/departures?cityId=${encodeURIComponent(boardCityId)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        departures?: DepartureRow[];
        generatedAtIst?: string;
      };
      setDepartures(data.departures ?? []);
      setGeneratedAtIst(data.generatedAtIst ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch departure board.');
    } finally {
      setLoading(false);
    }
  }, [boardCityId]);

  useEffect(() => {
    loadBoard();
    const interval = window.setInterval(loadBoard, 30_000);
    return () => window.clearInterval(interval);
  }, [loadBoard]);

  const boardCity = useMemo(
    () => cities.find((c) => c.id === boardCityId) ?? cities[0],
    [cities, boardCityId]
  );

  const cityOperationalSystems = useMemo(
    () =>
      systems.filter(
        (s) =>
          s.cityId === boardCityId &&
          (s.status === 'Operational' || s.status === 'Partially Operational')
      ),
    [systems, boardCityId]
  );

  const cityCorridorLines = useMemo(
    () => lines.filter((l) => l.cityId === boardCityId),
    [lines, boardCityId]
  );

  return (
    <div className="space-y-6 text-[#141821]">
      <div className="bg-white border border-[#E2E0DA] rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 border-b border-[#E2E0DA] pb-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-[#1D4ED8]">
              GTFS-Compatible Schedule Projection{' '}
              {generatedAtIst ? `· Updated ${generatedAtIst} IST` : ''}
            </p>
            <h2 className="text-lg sm:text-xl font-serif font-semibold text-[#141821] mt-0.5">
              Suburban EMU, Namo Bharat RRTS &amp; Trunk Departure Board
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Choose city departure board"
              value={boardCityId}
              onChange={(e) => setBoardCityId(e.target.value)}
              className="min-h-[38px] bg-[#F8F7F4] border border-[#E2E0DA] rounded-md px-3 text-xs font-medium text-[#141821] focus:outline-none focus:border-[#1D4ED8]"
            >
              {BOARD_CITIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadBoard}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-[#141821] bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] rounded-md whitespace-nowrap transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#1D4ED8] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Quick City Board Switcher Pills */}
        <div className="flex flex-wrap gap-1.5">
          {BOARD_CITIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setBoardCityId(c.id)}
              className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                boardCityId === c.id
                  ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8] font-semibold'
                  : 'bg-[#F8F7F4] border-[#E2E0DA] text-[#525866] hover:text-[#141821]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {error ? (
          <div className="p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-xs text-[#991B1B]">
            Unable to load platform departures ({error}).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F3F1EC] border-b border-[#E2E0DA] text-[#525866]">
                  <th className="py-2.5 px-3 font-medium">Service</th>
                  <th className="py-2.5 px-3 font-medium">Corridor &amp; Hub</th>
                  <th className="py-2.5 px-3 font-medium">Destination</th>
                  <th className="py-2.5 px-3 font-medium">Type</th>
                  <th className="py-2.5 px-3 font-medium">Platform</th>
                  <th className="py-2.5 px-3 font-medium text-right">Departs (IST)</th>
                  <th className="py-2.5 px-3 font-medium text-right">In</th>
                  <th className="py-2.5 px-3 font-medium">Crowd</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E0DA]">
                {departures.map((row) => (
                  <tr key={row.serviceCode} className="hover:bg-[#F8F7F4] transition-colors">
                    <td className="py-3 px-3 font-mono font-semibold text-[#141821] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Train className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                        <span>{row.serviceCode}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-[#141821]">{row.corridor}</div>
                      <div className="text-[11px] text-[#525866]">{row.originHub}</div>
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#141821]">{row.destination}</td>
                    <td className="py-3 px-3 text-[#525866] whitespace-nowrap">
                      {row.serviceType} · {row.coaches}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-[#1D4ED8] whitespace-nowrap">
                      {row.platform}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-right text-[#141821] whitespace-nowrap">
                      {row.departureIst}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          row.etaMin <= 3 ? 'text-[#B45309]' : 'text-[#0F766E]'
                        }`}
                      >
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {row.etaMin} min
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                      <span
                        className={
                          row.crowd === 'High'
                            ? 'text-[#B91C1C] font-semibold'
                            : row.crowd === 'Moderate'
                            ? 'text-[#B45309] font-medium'
                            : 'text-[#0F766E] font-medium'
                        }
                      >
                        {row.crowd}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Active Network Service Hours & Indexed Lines for the Selected City */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-[#E2E0DA] rounded-lg p-5 space-y-3">
          <div className="border-b border-[#E2E0DA] pb-3">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#525866]">
              Operating Hours &amp; Headways
            </p>
            <h3 className="text-base font-serif font-semibold text-[#141821] mt-0.5">
              {boardCity?.name} Active Operators ({cityOperationalSystems.length})
            </h3>
          </div>
          <div className="divide-y divide-[#E2E0DA]">
            {cityOperationalSystems.map((sys) => (
              <div key={sys.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#141821]">{sys.name}</span>
                  <span className="text-xs font-mono text-[#1D4ED8] tabular-nums shrink-0">
                    {sys.operationalLengthKm > 0
                      ? `${sys.operationalLengthKm} km${
                          sys.totalStations > 0
                            ? ` · ${sys.totalStations.toLocaleString()} stations`
                            : ''
                        }`
                      : 'Surface Fleet'}
                  </span>
                </div>
                <div className="text-xs font-mono text-[#525866]">
                  Hours: {sys.operatingHours} · Peak: {sys.headwayPeakMin}
                </div>
                <div className="text-[11px] text-[#525866]">
                  Fare: <strong className="text-[#141821] font-mono">{sys.fareRangeInr}</strong> ·{' '}
                  {sys.ticketingSystems.slice(0, 2).join(', ')}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E2E0DA] rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#E2E0DA] pb-3">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#525866]">
                Indexed Corridor Timetables
              </p>
              <h3 className="text-base font-serif font-semibold text-[#141821] mt-0.5">
                {boardCity?.name} Lines &amp; Terminals ({cityCorridorLines.length} indexed)
              </h3>
            </div>
          </div>
          {cityCorridorLines.length === 0 ? (
            <p className="text-xs text-[#525866]">
              Switch to the “All Lines &amp; Systems” tab above to browse all {systems.length} national transit systems across {cities.length} cities.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8F7F4] border-b border-[#E2E0DA] text-[#525866]">
                    <th className="py-2 px-3">Line</th>
                    <th className="py-2 px-3">Terminals</th>
                    <th className="py-2 px-3 text-right">Length</th>
                    <th className="py-2 px-3 text-right">Stations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E0DA]">
                  {cityCorridorLines.map((line) => (
                    <tr key={line.id} className="hover:bg-[#F8F7F4]/60">
                      <td className="py-2.5 px-3 font-semibold text-[#141821] whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: line.colorHex }}
                          />
                          <span>{line.name}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#525866]">
                        {line.startStation} ↔ {line.terminalStation}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {line.lengthKm} km
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {line.stationCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
