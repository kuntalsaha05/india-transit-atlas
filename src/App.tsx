import { useCallback, useEffect, useState } from 'react';
import { OfflineIndicator } from './components/PWAInstallControls';
import { SearchModal } from './components/SearchModal';
import { TicketBookingModal } from './components/TicketBookingModal';
import { TransitGoPlannerView } from './components/TransitGoPlannerView';
import { TransitGoSidebar, TransitGoView } from './components/TransitGoSidebar';
import {
  DisruptionsWorkspace,
  SavedPlacesWorkspace,
  SchedulesWorkspace,
  SettingsWorkspace,
  SystemMapWorkspace,
  TicketsWalletWorkspace,
} from './components/TransitGoWorkspaceViews';
import { LanguageProvider } from './context/LanguageContext';
import { TransitDataProvider, useTransitData } from './context/TransitDataContext';
import { ModeId } from './types/transit';
import { findNearestCity } from './utils/geoLocation';

function TransitGoShell() {
  const { cities } = useTransitData();
  const [activeView, setActiveView] = useState<TransitGoView>('plan-route');
  const [searchOpen, setSearchOpen] = useState(false);

  // User location & active city hub
  const [activeCityId, setActiveCityId] = useState<string>('delhi');
  const [userCoords, setUserCoords] = useState<[number, number] | null>(null);
  const [locationLabel, setLocationLabel] = useState<string>('Delhi (NCR) · Default Hub');
  const [disruptionCount, setDisruptionCount] = useState<number>(1);

  // Direct Ticket Booking Modal state
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingCityId, setBookingCityId] = useState<string | null>(null);
  const [bookingSystemId, setBookingSystemId] = useState<string | null>(null);

  // Cross-view selection state
  const [selectedModeId, setSelectedModeId] = useState<ModeId | 'all'>('all');
  const [selectedSystemId, setSelectedSystemId] = useState<string | null>(null);
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [mapCityId, setMapCityId] = useState<string | null>('delhi');
  const [mapStationId, setMapStationId] = useState<string | null>(null);
  const [selectedRailTrain, setSelectedRailTrain] = useState<{
    trainNumber: string | null;
    nonce: number;
  }>({ trainNumber: null, nonce: 0 });
  const [routePreset, setRoutePreset] = useState<{
    originName: string | null;
    destName: string | null;
    nonce: number;
  }>({ originName: null, destName: null, nonce: 0 });

  // Keyboard shortcut Cmd/Ctrl+K for global search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Fetch active disruption count for sidebar indicator
  useEffect(() => {
    let cancelled = false;
    fetch('/api/network-status/alerts')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { alerts?: unknown[] } | null) => {
        if (!cancelled && Array.isArray(data?.alerts)) {
          setDisruptionCount(data.alerts.length);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const requestUserLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationLabel('Geolocation unavailable in browser');
      return;
    }
    setLocationLabel('Detecting your nearest transit hub...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserCoords(coords);
        const nearest = findNearestCity(coords[0], coords[1], cities);
        setActiveCityId(nearest.city.id);
        setMapCityId(nearest.city.id);
        setLocationLabel(
          nearest.distanceKm < 80
            ? `${nearest.city.name} (${nearest.distanceKm} km from GPS)`
            : `Nearest Indian Hub: ${nearest.city.name} (${nearest.distanceKm} km)`
        );
      },
      () => {
        setLocationLabel(
          `${cities.find((c) => c.id === activeCityId)?.name || 'Delhi (NCR)'} · Manual Hub`
        );
      },
      { timeout: 8000 }
    );
  }, [cities, activeCityId]);

  useEffect(() => {
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          if (status.state === 'granted') {
            requestUserLocation();
          }
        })
        .catch(() => {});
    }
  }, [requestUserLocation]);

  const handleChangeCity = (cityId: string) => {
    setActiveCityId(cityId);
    setMapCityId(cityId);
    const name = cities.find((c) => c.id === cityId)?.name;
    if (name) setLocationLabel(`${name} · Selected Hub`);
  };

  const openCityProfile = (cityId: string) => {
    setSelectedCityId(cityId);
    setActiveCityId(cityId);
    setActiveView('saved');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSystemProfile = (systemId: string) => {
    setSelectedSystemId(systemId);
    setActiveView('schedules');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openModeDirectory = (modeId: ModeId) => {
    setSelectedModeId(modeId);
    setSelectedSystemId(null);
    setActiveView('schedules');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openMapCity = (cityId: string, stationId?: string) => {
    setMapCityId(cityId);
    setMapStationId(stationId ?? null);
    setActiveCityId(cityId);
    setActiveView('system-map');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openTrainInSchedules = (trainNumber: string) => {
    setSelectedRailTrain((prev) => ({ trainNumber, nonce: prev.nonce + 1 }));
    setActiveView('schedules');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openBookingModal = (cityId?: string, systemId?: string) => {
    setBookingCityId(cityId || activeCityId);
    setBookingSystemId(systemId || null);
    setBookingOpen(true);
  };

  const handlePlanRoutePreset = (
    cityId: string,
    originName: string,
    destName: string
  ) => {
    setActiveCityId(cityId);
    setMapCityId(cityId);
    setRoutePreset((prev) => ({
      originName,
      destName,
      nonce: prev.nonce + 1,
    }));
    setActiveView('plan-route');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8F7F4] text-[#141821] pb-16 lg:pb-0">
      <TransitGoSidebar
        activeView={activeView}
        activeCityId={activeCityId}
        cities={cities}
        disruptionCount={disruptionCount}
        onSelectView={(view) => {
          setActiveView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onChangeCity={handleChangeCity}
        onOpenSearch={() => setSearchOpen(true)}
      />

      <main className="flex-1 min-w-0">
        {activeView === 'plan-route' && (
          <TransitGoPlannerView
            activeCityId={activeCityId}
            userCoords={userCoords}
            initialOriginName={routePreset.originName}
            initialDestName={routePreset.destName}
            routePresetNonce={routePreset.nonce}
            onRequestLocate={requestUserLocation}
            onOpenBooking={openBookingModal}
            onOpenDisruptions={() => setActiveView('disruptions')}
          />
        )}

        {activeView === 'schedules' && (
          <SchedulesWorkspace
            activeCityId={activeCityId}
            selectedModeId={selectedModeId}
            selectedSystemId={selectedSystemId}
            onSelectMode={setSelectedModeId}
            onSelectSystem={setSelectedSystemId}
            onSelectCity={openCityProfile}
            onOpenMapCity={(cityId) => openMapCity(cityId)}
            initialRailTrainNumber={selectedRailTrain.trainNumber}
            railSelectNonce={selectedRailTrain.nonce}
          />
        )}

        {activeView === 'tickets' && (
          <TicketsWalletWorkspace
            activeCityId={activeCityId}
            onOpenMapCity={openMapCity}
            onOpenBooking={openBookingModal}
            onPlanCommute={handlePlanRoutePreset}
          />
        )}

        {activeView === 'disruptions' && (
          <DisruptionsWorkspace
            activeCityId={activeCityId}
            userCoords={userCoords}
            onRequestLocate={requestUserLocation}
            onSelectSystem={openSystemProfile}
            onSelectCity={openCityProfile}
            onOpenBooking={openBookingModal}
          />
        )}

        {activeView === 'saved' && (
          <SavedPlacesWorkspace
            activeCityId={activeCityId}
            selectedCityId={selectedCityId}
            userCoords={userCoords}
            onChangeCity={handleChangeCity}
            onSelectCity={setSelectedCityId}
            onSelectSystem={openSystemProfile}
            onOpenMapCity={(cityId) => openMapCity(cityId)}
            onOpenBooking={openBookingModal}
            onPlanToPlace={handlePlanRoutePreset}
          />
        )}

        {activeView === 'system-map' && (
          <SystemMapWorkspace
            mapCityId={mapCityId}
            mapStationId={mapStationId}
            userCoords={userCoords}
            onRequestLocate={requestUserLocation}
            onSelectCityProfile={openCityProfile}
            onSelectSystemProfile={openSystemProfile}
            onOpenBooking={openBookingModal}
          />
        )}

        {activeView === 'settings' && (
          <SettingsWorkspace onSelectCity={openCityProfile} />
        )}
      </main>

      <OfflineIndicator />

      <SearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectCity={openCityProfile}
        onSelectSystem={openSystemProfile}
        onSelectMode={openModeDirectory}
        onSelectStationOnMap={(cityId, stationId) => openMapCity(cityId, stationId)}
        onSelectTrain={openTrainInSchedules}
      />

      <TicketBookingModal
        isOpen={bookingOpen}
        initialCityId={bookingCityId}
        initialSystemId={bookingSystemId}
        onClose={() => setBookingOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <TransitDataProvider>
        <TransitGoShell />
      </TransitDataProvider>
    </LanguageProvider>
  );
}
