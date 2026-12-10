import React, { useCallback, useEffect, useState } from 'react';
import { Clock, RefreshCw, Train } from 'lucide-react';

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
  { id: 'delhi', label: 'Delhi RRTS & Airport Exp.' },
  { id: 'kolkata', label: 'Kolkata EMU & Underwater' },
  { id: 'chennai', label: 'Chennai Suburban & MRTS' },
  { id: 'hyderabad', label: 'Hyderabad MMTS & Metro' },
  { id: 'bengaluru', label: 'Bengaluru Namma Metro' },
];

interface SuburbanDepartureBoardProps {
  activeCityId: string;
}

export const SuburbanDepartureBoard: React.FC<SuburbanDepartureBoardProps> = ({
  activeCityId,
}) => {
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

  return (
    <div className="bg-[#111827] border border-slate-800 rounded-xl p-5 sm:p-6 space-y-4 text-slate-100">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-sky-400">
            GTFS-Compatible Live Schedule Board{' '}
            {generatedAtIst ? `· Updated ${generatedAtIst} IST` : ''}
          </p>
          <h2 className="text-lg sm:text-xl font-bold text-white mt-0.5">
            Suburban EMU, Namo Bharat RRTS &amp; Trunk Departure Board
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Choose city departure board"
            value={boardCityId}
            onChange={(e) => setBoardCityId(e.target.value)}
            className="min-h-[38px] bg-[#1E293B] border border-slate-700 rounded-lg px-3 text-xs font-medium text-white focus:outline-none focus:border-sky-500"
          >
            {BOARD_CITIES.map((c) => (
              <option key={c.id} value={c.id} className="bg-[#0F172A]">
                {c.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadBoard}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-100 bg-[#1E293B] hover:bg-slate-700 border border-slate-700 rounded-lg whitespace-nowrap transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="p-4 bg-red-950/50 border border-red-800/70 rounded-lg text-xs text-red-200">
          Unable to load live platform departures ({error}).
        </div>
      ) : (
        <div className="overflow-x-auto dark-scroll">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0B1120] border-b border-slate-800 text-slate-400">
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
            <tbody className="divide-y divide-slate-800/80">
              {departures.map((row) => (
                <tr key={row.serviceCode} className="hover:bg-[#1E293B]/60 transition-colors">
                  <td className="py-3 px-3 font-mono font-semibold text-white whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <Train className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                      <span>{row.serviceCode}</span>
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-100">{row.corridor}</div>
                    <div className="text-[11px] text-slate-400">{row.originHub}</div>
                  </td>
                  <td className="py-3 px-3 font-semibold text-white">{row.destination}</td>
                  <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                    {row.serviceType} · {row.coaches}
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold text-sky-300 whitespace-nowrap">
                    {row.platform}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right text-white whitespace-nowrap">
                    {row.departureIst}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        row.etaMin <= 3 ? 'text-amber-400' : 'text-teal-400'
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
                          ? 'text-rose-400 font-semibold'
                          : row.crowd === 'Moderate'
                          ? 'text-amber-400 font-medium'
                          : 'text-teal-400 font-medium'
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
  );
};
