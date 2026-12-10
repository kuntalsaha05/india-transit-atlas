import React, { useCallback, useEffect, useState } from 'react';
import { Accessibility, CheckCircle2, Plus } from 'lucide-react';
import { Station } from '../types/transit';

interface StationAuditEntry {
  id: string;
  stationId: string;
  stationName: string;
  cityId: string;
  elevatorStatus: 'Working' | 'Out of Service' | 'Not Available';
  escalatorStatus: 'Working' | 'Under Maintenance';
  washroomCleanliness: 'Clean' | 'Average' | 'Needs Attention';
  lastMileStand: 'Available' | 'Limited';
  crowdLevel: 'Low' | 'Moderate' | 'High';
  note: string;
  reportedAt: string;
}

interface StationAuditWidgetProps {
  station: Station;
}

export const StationAuditWidget: React.FC<StationAuditWidgetProps> = ({ station }) => {
  const [audits, setAudits] = useState<StationAuditEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [elevatorStatus, setElevatorStatus] =
    useState<StationAuditEntry['elevatorStatus']>('Working');
  const [escalatorStatus, setEscalatorStatus] =
    useState<StationAuditEntry['escalatorStatus']>('Working');
  const [washroomCleanliness, setWashroomCleanliness] =
    useState<StationAuditEntry['washroomCleanliness']>('Clean');
  const [lastMileStand, setLastMileStand] =
    useState<StationAuditEntry['lastMileStand']>('Available');
  const [crowdLevel, setCrowdLevel] = useState<StationAuditEntry['crowdLevel']>('Moderate');
  const [note, setNote] = useState('');

  const loadAudits = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/station-audits?stationId=${encodeURIComponent(station.id)}`);
      if (res.ok) {
        const data = (await res.json()) as { audits?: StationAuditEntry[] };
        setAudits(data.audits ?? []);
      }
    } catch {
      // non-blocking
    } finally {
      setLoading(false);
    }
  }, [station.id]);

  useEffect(() => {
    setFeedback(null);
    setErrorMsg(null);
    setFormOpen(false);
    loadAudits();
  }, [loadAudits]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/station-audits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stationId: station.id,
          stationName: station.name,
          cityId: station.cityId,
          elevatorStatus,
          escalatorStatus,
          washroomCleanliness,
          lastMileStand,
          crowdLevel,
          note: note.trim(),
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { audit?: StationAuditEntry };
      if (data.audit) {
        setAudits((prev) => [data.audit!, ...prev]);
      }
      setNote('');
      setFormOpen(false);
      setFeedback('Station accessibility & crowd report published.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save station audit.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pt-3 border-t border-[#E2E0DA] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141821]">
          <Accessibility className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
          <span>Commuter Accessibility Audit ({audits.length})</span>
        </span>
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
          <span>{formOpen ? 'Cancel' : 'Report Status'}</span>
        </button>
      </div>

      {feedback && (
        <div className="p-2.5 bg-[#ECFDF5] border border-[#A7F3D0] rounded text-[11px] text-[#065F46] flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded text-[11px] text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      {formOpen && (
        <form onSubmit={handleSubmit} className="p-3 bg-[#F8F7F4] border border-[#E2E0DA] rounded-md space-y-2.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-[#525866] mb-1">Elevator</label>
              <select
                value={elevatorStatus}
                onChange={(e) => setElevatorStatus(e.target.value as StationAuditEntry['elevatorStatus'])}
                className="w-full min-h-[34px] px-2 bg-white border border-[#E2E0DA] rounded text-xs"
              >
                <option value="Working">Working</option>
                <option value="Out of Service">Out of Service</option>
                <option value="Not Available">Not Available</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-[#525866] mb-1">Escalator</label>
              <select
                value={escalatorStatus}
                onChange={(e) => setEscalatorStatus(e.target.value as StationAuditEntry['escalatorStatus'])}
                className="w-full min-h-[34px] px-2 bg-white border border-[#E2E0DA] rounded text-xs"
              >
                <option value="Working">Working</option>
                <option value="Under Maintenance">Under Maintenance</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-[#525866] mb-1">Washrooms</label>
              <select
                value={washroomCleanliness}
                onChange={(e) => setWashroomCleanliness(e.target.value as StationAuditEntry['washroomCleanliness'])}
                className="w-full min-h-[34px] px-2 bg-white border border-[#E2E0DA] rounded text-xs"
              >
                <option value="Clean">Clean</option>
                <option value="Average">Average</option>
                <option value="Needs Attention">Needs Attention</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-[#525866] mb-1">Coach Crowding</label>
              <select
                value={crowdLevel}
                onChange={(e) => setCrowdLevel(e.target.value as StationAuditEntry['crowdLevel'])}
                className="w-full min-h-[34px] px-2 bg-white border border-[#E2E0DA] rounded text-xs"
              >
                <option value="Low">Low</option>
                <option value="Moderate">Moderate</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-[#525866] mb-1">Last-Mile E-Rickshaw / Auto Stand</label>
            <select
              value={lastMileStand}
              onChange={(e) => setLastMileStand(e.target.value as StationAuditEntry['lastMileStand'])}
              className="w-full min-h-[34px] px-2 bg-white border border-[#E2E0DA] rounded text-xs"
            >
              <option value="Available">Available at Exit Gate</option>
              <option value="Limited">Limited Availability</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] text-[#525866] mb-1">Quick Field Note (Optional)</label>
            <input
              type="text"
              maxLength={220}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Gate 2 lift operational, smooth feeder stand outside"
              className="w-full min-h-[34px] px-2.5 bg-white border border-[#E2E0DA] rounded text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[38px] bg-[#141821] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-semibold rounded-md transition-colors"
          >
            {submitting ? 'Submitting...' : 'Submit Station Report'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-[11px] text-[#7D8491]">Loading commuter reports...</p>
      ) : audits.length === 0 ? (
        <p className="text-[11px] text-[#525866]">
          No live commuter reports for {station.name} yet. Tap “Report Status” to log lift, escalator, or crowd conditions.
        </p>
      ) : (
        <div className="space-y-2 max-h-[180px] overflow-y-auto">
          {audits.slice(0, 3).map((a) => (
            <div key={a.id} className="p-2.5 bg-[#F8F7F4] border border-[#E2E0DA] rounded text-[11px] space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[#141821]">
                <span>Lift: {a.elevatorStatus} · Esc: {a.escalatorStatus}</span>
                <span className="text-[#0F766E]">Crowd: {a.crowdLevel}</span>
              </div>
              <div className="text-[#525866]">
                Washroom: {a.washroomCleanliness} · Feeder Stand: {a.lastMileStand}
              </div>
              <p className="text-[#525866] leading-snug">{a.note}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
