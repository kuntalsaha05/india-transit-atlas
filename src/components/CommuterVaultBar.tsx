import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CreditCard,
  MapPin,
  Navigation,
  Plus,
  Ticket,
  Trash2,
} from 'lucide-react';
import { useTransitData } from '../context/TransitDataContext';

interface SavedCommute {
  id: string;
  label: string;
  cityId: string;
  originStationId: string;
  originName: string;
  destinationName: string;
  typicalFareInr: number;
}

interface NcmcCardState {
  cardName: string;
  balanceInr: number;
  lowThresholdInr: number;
}

interface CommuterVaultState {
  commutes: SavedCommute[];
  ncmc: NcmcCardState;
}

const VAULT_STORAGE_KEY = 'india_transit_atlas_commuter_vault_v1';

const DEFAULT_VAULT: CommuterVaultState = {
  commutes: [
    {
      id: 'commute-default-1',
      label: 'Daily Office Commute',
      cityId: 'delhi',
      originStationId: 'st-delhi-rajiv-chowk',
      originName: 'Rajiv Chowk',
      destinationName: 'Millennium City Centre',
      typicalFareInr: 45,
    },
    {
      id: 'commute-default-2',
      label: 'Airport Express Run',
      cityId: 'delhi',
      originStationId: 'st-delhi-new-delhi',
      originName: 'New Delhi Metro',
      destinationName: 'IGI Airport T3',
      typicalFareInr: 60,
    },
  ],
  ncmc: {
    cardName: 'One Nation One Card (NCMC)',
    balanceInr: 240,
    lowThresholdInr: 100,
  },
};

interface CommuterVaultBarProps {
  activeCityId: string;
  onOpenMapCity: (cityId: string, stationId?: string) => void;
  onOpenBooking: (cityId?: string, systemId?: string) => void;
  onPlanCommute?: (cityId: string, originName: string, destinationName: string) => void;
}

export const CommuterVaultBar: React.FC<CommuterVaultBarProps> = ({
  activeCityId,
  onOpenMapCity,
  onOpenBooking,
  onPlanCommute,
}) => {
  const { cities, stations } = useTransitData();

  const [vault, setVault] = useState<CommuterVaultState>(() => {
    try {
      const raw = localStorage.getItem(VAULT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CommuterVaultState;
        if (parsed && Array.isArray(parsed.commutes) && parsed.ncmc) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_VAULT;
  });

  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('Home → Work');
  const [originId, setOriginId] = useState('');
  const [destId, setDestId] = useState('');
  const [fareInr, setFareInr] = useState('35');

  const cityStations = useMemo(
    () => stations.filter((s) => s.cityId === activeCityId),
    [stations, activeCityId]
  );

  useEffect(() => {
    if (cityStations.length >= 2) {
      setOriginId(cityStations[0].id);
      setDestId(cityStations[1].id);
    } else if (cityStations.length === 1) {
      setOriginId(cityStations[0].id);
      setDestId(cityStations[0].id);
    }
  }, [activeCityId, cityStations]);

  useEffect(() => {
    try {
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
    } catch {
      // ignore storage quota errors
    }
  }, [vault]);

  const handleSaveCommute = (e: React.FormEvent) => {
    e.preventDefault();
    const orig = cityStations.find((s) => s.id === originId) ?? cityStations[0];
    const dest = cityStations.find((s) => s.id === destId) ?? cityStations[1] ?? orig;
    if (!orig || !dest) return;

    const parsedFare = Math.max(5, Math.min(500, Number(fareInr) || 30));
    const next: SavedCommute = {
      id: `commute-${Date.now()}`,
      label: label.trim() || 'Saved Route',
      cityId: activeCityId,
      originStationId: orig.id,
      originName: orig.name,
      destinationName: dest.name,
      typicalFareInr: parsedFare,
    };

    setVault((prev) => ({
      ...prev,
      commutes: [next, ...prev.commutes].slice(0, 6),
    }));
    setAdding(false);
  };

  const handleRemoveCommute = (id: string) => {
    setVault((prev) => ({
      ...prev,
      commutes: prev.commutes.filter((c) => c.id !== id),
    }));
  };

  const adjustBalance = (delta: number) => {
    setVault((prev) => ({
      ...prev,
      ncmc: {
        ...prev.ncmc,
        balanceInr: Math.max(0, Math.min(10000, prev.ncmc.balanceInr + delta)),
      },
    }));
  };

  const isLowBalance = vault.ncmc.balanceInr < vault.ncmc.lowThresholdInr;
  const activeCityName = cities.find((c) => c.id === activeCityId)?.name ?? 'City';

  return (
    <section
      aria-label="Saved Commutes and NCMC Card Tracker"
      className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch text-[#141821]"
    >
      {/* Saved Commutes Panel */}
      <div className="lg:col-span-7 bg-white border border-[#E2E0DA] rounded-lg p-5 space-y-4 flex flex-col justify-between">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E0DA] pb-3">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#1D4ED8]">
                Personal Commuter Vault · Saved Locally
              </p>
              <h2 className="text-base sm:text-lg font-serif font-semibold text-[#141821] mt-0.5">
                Saved Home &amp; Work Commutes
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setAdding((v) => !v)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141821] bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] rounded-md whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#1D4ED8]" aria-hidden="true" />
              <span>{adding ? 'Cancel' : `Save ${activeCityName.split(' ')[0]} Route`}</span>
            </button>
          </div>

          {adding && cityStations.length > 0 && (
            <form
              onSubmit={handleSaveCommute}
              className="p-3.5 bg-[#F8F7F4] border border-[#E2E0DA] rounded-md grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
            >
              <div>
                <label className="block text-[11px] text-[#525866] mb-1">Label</label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Home → Office"
                  className="w-full min-h-[38px] px-2.5 text-xs bg-white border border-[#E2E0DA] text-[#141821] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#525866] mb-1">From Station</label>
                <select
                  value={originId}
                  onChange={(e) => setOriginId(e.target.value)}
                  className="w-full min-h-[38px] px-2 text-xs bg-white border border-[#E2E0DA] text-[#141821] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                >
                  {cityStations.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#525866] mb-1">To Station</label>
                <select
                  value={destId}
                  onChange={(e) => setDestId(e.target.value)}
                  className="w-full min-h-[38px] px-2 text-xs bg-white border border-[#E2E0DA] text-[#141821] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                >
                  {cityStations.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-20">
                  <label className="block text-[11px] text-[#525866] mb-1">Fare (₹)</label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={fareInr}
                    onChange={(e) => setFareInr(e.target.value)}
                    className="w-full min-h-[38px] px-2 text-xs font-mono bg-white border border-[#E2E0DA] text-[#141821] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[38px] flex-1 px-3 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors"
                >
                  Save
                </button>
              </div>
            </form>
          )}

          {vault.commutes.length === 0 ? (
            <p className="text-xs text-[#525866]">
              No saved commutes yet. Add your frequent station pair for one-tap planning and NCMC fare deduction.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E0DA]">
              {vault.commutes.map((c) => {
                const city = cities.find((ct) => ct.id === c.cityId);
                return (
                  <div
                    key={c.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <Bookmark className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" aria-hidden="true" />
                        <span className="font-semibold text-[#141821] truncate">{c.label}</span>
                        <span className="text-[#6B7280] font-mono">
                          · {city?.name.replace(' (NCR)', '').replace(' (MMR)', '') ?? c.cityId}
                        </span>
                      </div>
                      <div className="text-xs text-[#525866] mt-0.5 truncate tabular-nums">
                        {c.originName} → {c.destinationName} (₹{c.typicalFareInr})
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {onPlanCommute && (
                        <button
                          type="button"
                          onClick={() => onPlanCommute(c.cityId, c.originName, c.destinationName)}
                          className="min-h-[34px] inline-flex items-center gap-1 px-2.5 text-[11px] font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap transition-colors"
                        >
                          <Navigation className="w-3 h-3" aria-hidden="true" />
                          <span>Plan</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => adjustBalance(-c.typicalFareInr)}
                        className="min-h-[34px] px-2.5 text-[11px] font-mono font-semibold text-[#0F766E] bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] rounded-md whitespace-nowrap transition-colors"
                        title="Deduct this trip fare from NCMC balance"
                      >
                        Tap -₹{c.typicalFareInr}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenMapCity(c.cityId, c.originStationId)}
                        className="min-h-[34px] inline-flex items-center gap-1 px-2.5 text-[11px] font-medium text-[#141821] bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] rounded-md whitespace-nowrap transition-colors"
                      >
                        <MapPin className="w-3 h-3 text-[#525866]" aria-hidden="true" />
                        <span>Map</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveCommute(c.id)}
                        aria-label={`Remove ${c.label}`}
                        className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center text-[#6B7280] hover:text-[#B91C1C] rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* NCMC / Smart Card Balance Reminder */}
      <div className="lg:col-span-5 bg-white border border-[#E2E0DA] rounded-lg p-5 flex flex-col justify-between space-y-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E0DA] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#0F766E]">
                  NCMC / Metro Smart Card
                </p>
                <h2 className="text-base font-serif font-semibold text-[#141821]">
                  Balance &amp; Top-Up Vault
                </h2>
              </div>
            </div>
            <span className="text-2xl font-mono font-bold tabular-nums text-[#141821]">
              ₹{vault.ncmc.balanceInr.toLocaleString('en-IN')}
            </span>
          </div>

          {isLowBalance ? (
            <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-md flex items-start gap-2 text-xs text-[#92400E]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" aria-hidden="true" />
              <span>
                Low balance alert: below ₹{vault.ncmc.lowThresholdInr}. Recharge before gate tap to keep your 10% NCMC smart-card discount active.
              </span>
            </div>
          ) : (
            <p className="text-xs text-[#525866] leading-relaxed">
              Track your RuPay NCMC / city metro card balance across Delhi, Mumbai 1, Namma Metro, Kochi 1, and Chennai Singara cards. Tap any saved commute on the left to deduct a trip.
            </p>
          )}
        </div>

        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => adjustBalance(100)}
              className="min-h-[38px] px-3 text-xs font-mono font-semibold text-[#141821] bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] rounded-md transition-colors"
            >
              +₹100
            </button>
            <button
              type="button"
              onClick={() => adjustBalance(500)}
              className="min-h-[38px] px-3 text-xs font-mono font-semibold text-[#141821] bg-[#F8F7F4] hover:bg-[#F3F1EC] border border-[#E2E0DA] rounded-md transition-colors"
            >
              +₹500
            </button>
            <button
              type="button"
              onClick={() => adjustBalance(-30)}
              className="min-h-[38px] px-3 text-xs font-mono font-medium text-[#525866] bg-white hover:bg-[#F8F7F4] border border-[#E2E0DA] rounded-md transition-colors"
            >
              -₹30 Ride
            </button>
            <button
              type="button"
              onClick={() => onOpenBooking(activeCityId)}
              className="min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap"
            >
              <Ticket className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Recharge Portal</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
