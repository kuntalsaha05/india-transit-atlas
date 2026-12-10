import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Leaf, Navigation, Ticket, Train } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useTransitData } from '../context/TransitDataContext';
import { Station } from '../types/transit';
import { haversineKm } from '../utils/geoLocation';

export interface ActiveMultiModalRoute {
  origin: Station;
  destination: Station;
  accessCoords?: [number, number];
  distanceKm: number;
  totalMinutes: number;
  fareInr: number;
}

interface MultiModalRouteCardProps {
  cityId: string;
  userCoords: [number, number] | null;
  onRouteChange?: (route: ActiveMultiModalRoute | null) => void;
  onOpenBooking: (cityId?: string, systemId?: string) => void;
}

export const MultiModalRouteCard: React.FC<MultiModalRouteCardProps> = ({
  cityId,
  userCoords,
  onRouteChange,
  onOpenBooking,
}) => {
  const { t } = useLanguage();
  const { cities, stations, lines, ticketingProfiles } = useTransitData();

  const city = useMemo(() => cities.find((c) => c.id === cityId) ?? cities[0], [cities, cityId]);
  const cityStations = useMemo(
    () => stations.filter((s) => s.cityId === cityId),
    [stations, cityId]
  );

  const [originId, setOriginId] = useState<string>('');
  const [destId, setDestId] = useState<string>('');
  const [lastMileMode, setLastMileMode] = useState<'walk' | 'feeder'>('walk');

  useEffect(() => {
    if (cityStations.length === 0) {
      setOriginId('');
      setDestId('');
      return;
    }
    const refLat = userCoords ? userCoords[0] : city.coordinates[0];
    const refLng = userCoords ? userCoords[1] : city.coordinates[1];
    const sorted = [...cityStations].sort(
      (a, b) =>
        haversineKm(refLat, refLng, a.latitude, a.longitude) -
        haversineKm(refLat, refLng, b.latitude, b.longitude)
    );
    setOriginId(sorted[0].id);
    setDestId((sorted[sorted.length - 1] ?? sorted[0]).id);
  }, [cityId, cityStations, userCoords, city.coordinates]);

  const origin = useMemo(
    () => cityStations.find((s) => s.id === originId) ?? cityStations[0] ?? null,
    [cityStations, originId]
  );
  const destination = useMemo(
    () => cityStations.find((s) => s.id === destId) ?? cityStations[1] ?? cityStations[0] ?? null,
    [cityStations, destId]
  );

  const routeCalc = useMemo(() => {
    if (!origin || !destination) return null;

    const straightKm = haversineKm(
      origin.latitude,
      origin.longitude,
      destination.latitude,
      destination.longitude
    );
    // Rail track curvature factor (~1.18x)
    const railKm = Number(Math.max(1.8, straightKm * 1.18).toFixed(1));

    const sharedLineId = origin.lineIds.find((id) => destination.lineIds.includes(id));
    const sharedLine = sharedLineId ? lines.find((l) => l.id === sharedLineId) : undefined;
    const originLine = lines.find((l) => origin.lineIds.includes(l.id));
    const destLine = lines.find((l) => destination.lineIds.includes(l.id));
    const needsInterchange = !sharedLine && origin.id !== destination.id;

    // Access leg from GPS or 0.6 km typical station neighborhood walk
    const accessKm = userCoords
      ? Number(
          Math.min(
            8,
            haversineKm(userCoords[0], userCoords[1], origin.latitude, origin.longitude) * 1.2
          ).toFixed(1)
        )
      : 0.6;
    const accessMin = Math.max(3, Math.round((accessKm / (accessKm > 1.8 ? 16 : 4.5)) * 60));
    const accessLabel = accessKm > 1.8 ? 'E-Rickshaw / Auto' : 'Walk';
    const accessFareInr = accessKm > 1.8 ? Math.round(15 + accessKm * 6) : 0;

    // Rail leg time & 2026 slab fare lookup
    const railMin = Math.max(6, Math.round((railKm / 33) * 60) + (needsInterchange ? 7 : 2));
    const lastMileMin = lastMileMode === 'walk' ? 6 : 9;
    const lastMileFare = lastMileMode === 'walk' ? 0 : 15;

    const profile =
      ticketingProfiles.find((p) => p.systemId === origin.systemId) ??
      ticketingProfiles.find((p) => p.cityId === cityId);

    let railFareInr = 30;
    if (profile && profile.fareSlabs.length > 0) {
      const idx =
        railKm <= 2
          ? 0
          : railKm <= 5
          ? 1
          : railKm <= 12
          ? 2
          : railKm <= 20
          ? 3
          : profile.fareSlabs.length - 1;
      const slab = profile.fareSlabs[Math.min(idx, profile.fareSlabs.length - 1)];
      railFareInr = slab.smartCardOrNcmcInr || slab.standardInr;
    }

    const totalFareInr = accessFareInr + railFareInr + lastMileFare;
    const totalMinutes = accessMin + railMin + lastMileMin;

    // Sustainability & Commute Cost Impact (Indian urban emission factors)
    // Metro/Suburban Electric: ~28 g CO2/pkm | Two-wheeler: ~72 g/pkm | Petrol Car/Cab: ~171 g/pkm
    const totalKm = Number((accessKm + railKm + (lastMileMode === 'walk' ? 0.5 : 1.5)).toFixed(1));
    const transitCo2Kg = Number(((totalKm * 28) / 1000).toFixed(2));
    const bikeCo2Kg = Number(((totalKm * 72) / 1000).toFixed(2));
    const carCo2Kg = Number(((totalKm * 171) / 1000).toFixed(2));
    const co2SavedVsCarKg = Number(Math.max(0.1, carCo2Kg - transitCo2Kg).toFixed(2));
    const monthlyCo2SavedKg = Number((co2SavedVsCarKg * 44).toFixed(1));

    const cabFareInr = Math.max(95, Math.round(45 + totalKm * 19));
    const bikeFuelInr = Math.max(15, Math.round(totalKm * 3.2));
    const tripSavingsInr = Math.max(0, cabFareInr - totalFareInr);
    const monthlySavingsInr = tripSavingsInr * 44;

    return {
      railKm,
      totalKm,
      accessKm,
      accessMin,
      accessLabel,
      accessFareInr,
      railMin,
      railFareInr,
      lastMileMin,
      lastMileFare,
      totalFareInr,
      totalMinutes,
      sharedLine,
      originLine,
      destLine,
      needsInterchange,
      transitCo2Kg,
      bikeCo2Kg,
      carCo2Kg,
      co2SavedVsCarKg,
      monthlyCo2SavedKg,
      cabFareInr,
      bikeFuelInr,
      tripSavingsInr,
      monthlySavingsInr,
    };
  }, [origin, destination, userCoords, lines, ticketingProfiles, cityId, lastMileMode]);

  useEffect(() => {
    if (!onRouteChange) return;
    if (!origin || !destination || !routeCalc || origin.id === destination.id) {
      onRouteChange(null);
      return;
    }
    onRouteChange({
      origin,
      destination,
      accessCoords: userCoords ?? undefined,
      distanceKm: routeCalc.railKm,
      totalMinutes: routeCalc.totalMinutes,
      fareInr: routeCalc.totalFareInr,
    });
  }, [origin, destination, routeCalc, userCoords, onRouteChange]);

  if (cityStations.length < 2 || !origin || !destination || !routeCalc) {
    return null;
  }

  return (
    <div className="bg-white border border-[#E2E0DA] rounded-xl p-4 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-[#E2E0DA] pb-2.5">
        <div className="flex items-center gap-1.5">
          <Navigation className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
          <h3 className="text-sm font-serif font-semibold text-[#141821]">
            {t('doorToDoorRouter')}
          </h3>
        </div>
        <span className="text-[11px] font-mono text-[#0F766E] tabular-nums">
          {routeCalc.totalMinutes} min · ₹{routeCalc.totalFareInr}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2">
        <div className="flex items-center gap-2">
          <label htmlFor="mm-origin" className="text-[11px] font-mono text-[#525866] w-12 shrink-0">
            From
          </label>
          <select
            id="mm-origin"
            value={origin.id}
            onChange={(e) => setOriginId(e.target.value)}
            className="flex-1 min-h-[38px] px-2.5 py-1 text-xs bg-[#F8F7F4] border border-[#E2E0DA] rounded-md text-[#141821]"
          >
            {cityStations.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="mm-dest" className="text-[11px] font-mono text-[#525866] w-12 shrink-0">
            To
          </label>
          <select
            id="mm-dest"
            value={destination.id}
            onChange={(e) => setDestId(e.target.value)}
            className="flex-1 min-h-[38px] px-2.5 py-1 text-xs bg-[#F8F7F4] border border-[#E2E0DA] rounded-md text-[#141821]"
          >
            {cityStations.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Step-by-step multi-modal legs */}
      <ol className="space-y-2 text-xs border-t border-[#E2E0DA] pt-3">
        <li className="flex items-start justify-between gap-2">
          <span className="text-[#525866]">
            <strong className="text-[#141821]">1. {routeCalc.accessLabel}</strong> to {origin.name} ({routeCalc.accessKm} km)
          </span>
          <span className="font-mono text-[#141821] shrink-0 tabular-nums">
            {routeCalc.accessMin}m · ₹{routeCalc.accessFareInr}
          </span>
        </li>
        <li className="flex items-start justify-between gap-2">
          <span className="text-[#525866]">
            <strong className="text-[#1D4ED8] inline-flex items-center gap-1">
              <Train className="w-3 h-3" aria-hidden="true" />
              {routeCalc.sharedLine
                ? routeCalc.sharedLine.name
                : `${routeCalc.originLine?.name || 'Metro'} → ${routeCalc.destLine?.name || 'Interchange'}`}
            </strong>{' '}
            ({routeCalc.railKm} km{routeCalc.needsInterchange ? ' · 1 interchange' : ' · Direct'})
          </span>
          <span className="font-mono text-[#1D4ED8] font-semibold shrink-0 tabular-nums">
            {routeCalc.railMin}m · ₹{routeCalc.railFareInr}
          </span>
        </li>
        <li className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[#525866]">
            <strong className="text-[#141821]">3. Last-mile:</strong>
            <button
              type="button"
              onClick={() => setLastMileMode((m) => (m === 'walk' ? 'feeder' : 'walk'))}
              className="text-[#1D4ED8] hover:underline font-medium"
            >
              {lastMileMode === 'walk' ? 'Walk (Switch to Feeder)' : 'Feeder Bus/Auto (Switch to Walk)'}
            </button>
          </div>
          <span className="font-mono text-[#141821] shrink-0 tabular-nums">
            {routeCalc.lastMileMin}m · ₹{routeCalc.lastMileFare}
          </span>
        </li>
      </ol>

      {/* Sustainability & Commute Cost Impact */}
      <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#065F46]">
            <Leaf className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('carbonSavingsTitle')}</span>
          </span>
          <span className="text-[11px] font-mono font-semibold text-[#065F46] tabular-nums">
            -{routeCalc.co2SavedVsCarKg} kg CO₂
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums pt-1 border-t border-[#A7F3D0]/70">
          <div>
            <div className="font-sans text-[#047857]">Transit</div>
            <div className="font-semibold text-[#064E3B]">₹{routeCalc.totalFareInr}</div>
            <div className="text-[10px] text-[#047857]">{routeCalc.transitCo2Kg} kg CO₂</div>
          </div>
          <div>
            <div className="font-sans text-[#047857]">2-Wheeler</div>
            <div className="font-semibold text-[#141821]">₹{routeCalc.bikeFuelInr}</div>
            <div className="text-[10px] text-[#525866]">{routeCalc.bikeCo2Kg} kg CO₂</div>
          </div>
          <div>
            <div className="font-sans text-[#047857]">Car / Cab</div>
            <div className="font-semibold text-[#141821]">₹{routeCalc.cabFareInr}</div>
            <div className="text-[10px] text-[#525866]">{routeCalc.carCo2Kg} kg CO₂</div>
          </div>
        </div>

        <div className="text-[11px] text-[#065F46] leading-snug">
          Monthly commuter impact (44 trips): save{' '}
          <strong className="font-mono">₹{routeCalc.monthlySavingsInr.toLocaleString()}</strong> &amp;{' '}
          <strong className="font-mono">{routeCalc.monthlyCo2SavedKg} kg CO₂</strong> vs. cab/car.
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onOpenBooking(cityId, origin.systemId)}
          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap"
        >
          <Ticket className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Book ₹{routeCalc.railFareInr} NCMC/QR Fare</span>
        </button>
        <a
          href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${origin.latitude}%2C${origin.longitude}%3B${destination.latitude}%2C${destination.longitude}`}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[40px] inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#141821] bg-[#F8F7F4] hover:bg-[#EBE8E1] border border-[#E2E0DA] rounded-md whitespace-nowrap"
        >
          <span>OSRM</span>
          <ArrowRight className="w-3 h-3" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
};
