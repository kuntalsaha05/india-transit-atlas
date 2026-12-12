import React from 'react';
import { Car, Footprints, MapPin, Navigation } from 'lucide-react';
import { EndpointLastMilePlan, LastMileOption } from '../utils/lastMileConnectivity';

interface FirstLastMilePanelProps {
  firstMile: EndpointLastMilePlan;
  lastMile: EndpointLastMilePlan;
}

const OptionCard: React.FC<{ option: LastMileOption }> = ({ option }) => {
  const Icon =
    option.mode === 'walk'
      ? Footprints
      : option.mode === 'auto'
      ? Navigation
      : Car;

  const isHighlighted = option.isCheapest || option.isFastest;

  return (
    <div
      className={`rounded-md border p-2.5 flex flex-col justify-between space-y-1.5 transition-colors ${
        option.isCheapest
          ? 'bg-[#F0FDFA] border-[#99F6E4]'
          : option.isFastest
          ? 'bg-[#EFF6FF] border-[#BFDBFE]'
          : 'bg-[#F8F7F4] border-[#E2E0DA]'
      }`}
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#141821] truncate">
            <Icon
              className={`w-3.5 h-3.5 shrink-0 ${
                option.mode === 'walk'
                  ? 'text-[#0F766E]'
                  : option.mode === 'auto'
                  ? 'text-[#B45309]'
                  : 'text-[#1D4ED8]'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">{option.label}</span>
          </span>
        </div>

        {isHighlighted && (
          <div className="flex flex-wrap gap-1">
            {option.isCheapest && (
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wide text-[#0F766E]">
                Cheapest
              </span>
            )}
            {option.isFastest && (
              <span className="text-[10px] font-mono font-semibold uppercase tracking-wide text-[#1D4ED8]">
                Fastest
              </span>
            )}
          </div>
        )}
      </div>

      <div className="space-y-0.5 tabular-nums">
        <div className="text-xs font-mono font-semibold text-[#141821]">
          {option.isFree ? `${option.durationMin} min` : `~${option.durationMin} min`}
        </div>
        <div className="text-[10px] font-mono text-[#525866]">
          {option.distanceKm.toFixed(1)} km · {option.speedNote}
        </div>
      </div>

      <div className="pt-1 border-t border-[#E2E0DA]/80 space-y-0.5 tabular-nums">
        <div
          className={`text-xs font-mono font-semibold ${
            option.isFree ? 'text-[#0F766E]' : 'text-[#141821]'
          }`}
        >
          {option.fareText}
        </div>
        <div className="text-[9px] leading-tight text-[#525866]">
          {option.fareDisclaimer}
        </div>
      </div>
    </div>
  );
};

const MileSection: React.FC<{ plan: EndpointLastMilePlan }> = ({ plan }) => {
  const isFirst = plan.legType === 'first-mile';
  const heading = isFirst ? 'First Mile · To Origin Station' : 'Last Mile · From Final Station';
  const directionLine = isFirst
    ? `${plan.placeLabel} → ${plan.stationName}`
    : `${plan.stationName} → ${plan.placeLabel}`;

  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#525866]">
            {heading}
          </div>
          <div className="text-xs font-semibold text-[#141821] mt-0.5 truncate" title={directionLine}>
            {directionLine}
          </div>
        </div>
        <span className="text-[11px] font-mono text-[#525866] shrink-0 tabular-nums">
          {plan.distanceKm.toFixed(1)} km
        </span>
      </div>

      {plan.isNonStationPlace ? (
        <div className="px-2.5 py-1.5 rounded bg-[#EFF6FF] border border-[#BFDBFE] flex items-start gap-1.5 text-[11px] text-[#1E3A8A]">
          <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#1D4ED8]" aria-hidden="true" />
          <span>
            Nearest station for <strong>{plan.placeLabel}</strong>:{' '}
            <strong>{plan.stationName}</strong> ({plan.distanceKm.toFixed(1)} km ·{' '}
            {plan.distanceSourceLabel})
          </span>
        </div>
      ) : (
        <div className="text-[10px] text-[#525866]">
          {plan.distanceSourceLabel}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {plan.options.map((opt) => (
          <OptionCard key={`${plan.legType}-${opt.mode}`} option={opt} />
        ))}
      </div>
    </div>
  );
};

export const FirstLastMilePanel: React.FC<FirstLastMilePanelProps> = ({
  firstMile,
  lastMile,
}) => {
  return (
    <section
      aria-label="First mile and last mile connectivity"
      className="rounded-lg bg-white border border-[#E2E0DA] p-4 space-y-3.5"
    >
      <div className="space-y-0.5 border-b border-[#E2E0DA] pb-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-serif font-semibold text-[#141821]">
            First Mile / Last Mile
          </h2>
          <span className="text-[10px] font-mono uppercase tracking-wide text-[#525866]">
            Walk · Auto · Cab
          </span>
        </div>
        <p className="text-[11px] text-[#525866] leading-snug">
          Compare station access options side by side. Walking is free (5 km/h); auto &amp; cab fares are{' '}
          <strong className="font-semibold text-[#141821]">indicative, not live fares</strong>.
        </p>
      </div>

      <MileSection plan={firstMile} />

      <div className="border-t border-[#E2E0DA] pt-3">
        <MileSection plan={lastMile} />
      </div>
    </section>
  );
};
