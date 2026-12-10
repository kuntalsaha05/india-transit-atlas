import React from 'react';
import {
  AlertTriangle,
  Bookmark,
  CalendarClock,
  Compass,
  Map as MapIcon,
  Navigation,
  Search,
  Settings,
  Ticket,
} from 'lucide-react';
import { City } from '../types/transit';

export type TransitGoView =
  | 'plan-route'
  | 'schedules'
  | 'tickets'
  | 'disruptions'
  | 'saved'
  | 'system-map'
  | 'settings';

interface TransitGoSidebarProps {
  activeView: TransitGoView;
  activeCityId: string;
  cities: City[];
  disruptionCount: number;
  onSelectView: (view: TransitGoView) => void;
  onChangeCity: (cityId: string) => void;
  onOpenSearch: () => void;
}

const NAV_ITEMS: {
  id: TransitGoView;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'plan-route', label: 'Plan Route', mobileLabel: 'Plan', icon: Navigation },
  { id: 'schedules', label: 'Schedules & Lines', mobileLabel: 'Lines', icon: CalendarClock },
  { id: 'tickets', label: 'Tickets & Wallet', mobileLabel: 'Tickets', icon: Ticket },
  { id: 'disruptions', label: 'Disruptions & Alerts', mobileLabel: 'Alerts', icon: AlertTriangle },
  { id: 'saved', label: 'Saved Places', mobileLabel: 'Saved', icon: Bookmark },
  { id: 'system-map', label: 'System Map', mobileLabel: 'Map', icon: MapIcon },
];

export const TransitGoSidebar: React.FC<TransitGoSidebarProps> = ({
  activeView,
  activeCityId,
  cities,
  disruptionCount,
  onSelectView,
  onChangeCity,
  onOpenSearch,
}) => {
  return (
    <>
      {/* Desktop Fixed Vertical Rail — Unified Editorial Atlas Surface */}
      <aside className="hidden lg:flex lg:flex-col w-[240px] shrink-0 h-screen sticky top-0 bg-white border-r border-[#E2E0DA] text-[#141821] select-none z-40">
        {/* Brand Header */}
        <div className="px-4 pt-5 pb-4 border-b border-[#E2E0DA] space-y-3.5">
          <button
            type="button"
            onClick={() => onSelectView('plan-route')}
            className="w-full flex items-center gap-2.5 text-left group"
          >
            <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-[#1D4ED8]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-[17px] font-serif font-semibold tracking-tight text-[#141821] leading-none">
                TransitGo
              </div>
              <div className="text-[11px] font-mono text-[#525866] mt-1 truncate">
                India Transit Atlas
              </div>
            </div>
          </button>

          {/* City Hub Switcher + Quick Search */}
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Active Indian city hub"
              value={activeCityId}
              onChange={(e) => onChangeCity(e.target.value)}
              className="flex-1 min-w-0 min-h-[36px] bg-[#F8F7F4] hover:bg-white border border-[#E2E0DA] rounded-md px-2.5 text-xs font-medium text-[#141821] focus:outline-none focus:border-[#1D4ED8] transition-colors"
            >
              {cities.map((c) => (
                <option key={c.id} value={c.id} className="bg-white text-[#141821]">
                  {c.name.replace(' (NCR)', '').replace(' (MMR)', '')}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Global search"
              title="Search cities, stations, lines, trains"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center bg-[#F8F7F4] hover:bg-[#EFF6FF] border border-[#E2E0DA] hover:border-[#BFDBFE] rounded-md text-[#525866] hover:text-[#1D4ED8] transition-colors shrink-0"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Primary Workspace Navigation */}
        <nav aria-label="Primary TransitGo views" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto dark-scroll">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`w-full min-h-[40px] px-3 py-2 rounded-md flex items-center justify-between gap-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] font-semibold'
                    : 'text-[#525866] hover:text-[#141821] hover:bg-[#F8F7F4] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#1D4ED8]' : 'text-[#64748B]'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'disruptions' && disruptionCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-[#B45309] shrink-0">
                    {disruptionCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom-Anchored Settings & User Profile (Alex) */}
        <div className="p-3 border-t border-[#E2E0DA] space-y-1.5">
          <button
            type="button"
            onClick={() => onSelectView('settings')}
            className={`w-full min-h-[40px] px-3 py-2 rounded-md flex items-center gap-2.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
              activeView === 'settings'
                ? 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] font-semibold'
                : 'text-[#525866] hover:text-[#141821] hover:bg-[#F8F7F4] border border-transparent'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('tickets')}
            className="w-full px-3 py-2.5 rounded-lg bg-[#F8F7F4] hover:bg-[#EFF6FF]/60 border border-[#E2E0DA] flex items-center gap-2.5 text-left transition-colors"
            title="View Alex's NCMC Wallet & Saved Passes"
          >
            <div className="w-8 h-8 rounded-full bg-[#1D4ED8] text-white font-semibold text-xs flex items-center justify-center shrink-0">
              AX
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#141821] truncate">Alex</div>
              <div className="text-[11px] text-[#525866] truncate">Unified NCMC Pass</div>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Top Compact Header */}
      <header className="lg:hidden sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E2E0DA] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectView('plan-route')}
          className="flex items-center gap-2 text-left"
        >
          <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center">
            <Compass className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
          </div>
          <span className="text-base font-serif font-semibold text-[#141821] tracking-tight">
            TransitGo
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <select
            aria-label="Select city hub"
            value={activeCityId}
            onChange={(e) => onChangeCity(e.target.value)}
            className="min-h-[38px] max-w-[132px] bg-[#F8F7F4] border border-[#E2E0DA] rounded-md px-2 text-xs text-[#141821]"
          >
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name.replace(' (NCR)', '').replace(' (MMR)', '')}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search"
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-md bg-[#F8F7F4] border border-[#E2E0DA] text-[#141821]"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onSelectView('settings')}
            aria-label="Settings"
            className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-md border ${
              activeView === 'settings'
                ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                : 'bg-[#F8F7F4] border-[#E2E0DA] text-[#141821]'
            }`}
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar */}
      <nav
        aria-label="Mobile TransitGo navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E0DA] pb-safe"
      >
        <div className="grid grid-cols-6">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`min-h-[54px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  isActive ? 'text-[#1D4ED8] font-semibold' : 'text-[#525866]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
