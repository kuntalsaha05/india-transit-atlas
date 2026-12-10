import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`min-h-[38px] inline-flex items-center gap-1.5 font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-md transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Install Offline App</span>
      </button>
    );
  }

  // Fallback for iOS Safari or browsers where beforeinstallprompt has not fired yet
  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`min-h-[38px] inline-flex items-center gap-1.5 font-medium text-[#141821] bg-[#F8F7F4] hover:bg-[#EBE8E1] border border-[#E2E0DA] rounded-md transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141821]/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install India Transit Atlas"
        >
          <div className="w-full max-w-md bg-white border border-[#E2E0DA] rounded-xl p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#0F766E]">
                  Offline-Ready PWA
                </p>
                <h3 className="text-lg font-serif font-semibold text-[#141821] mt-0.5">
                  Install India Transit Atlas
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-md hover:bg-[#F8F7F4] text-[#525866]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-[#525866] space-y-2 list-decimal pl-5 leading-relaxed">
                <li>
                  Tap the <strong className="text-[#141821]">Share</strong> button in the Safari browser toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-[#141821]">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-[#141821]">Add</strong> to launch India Transit Atlas full-screen with cached offline fares and corridor maps.
                </li>
              </ol>
            ) : (
              <ol className="text-sm text-[#525866] space-y-2 list-decimal pl-5 leading-relaxed">
                <li>
                  Open your browser menu or look for the <strong className="text-[#141821]">Install</strong> icon in the address bar.
                </li>
                <li>
                  Select <strong className="text-[#141821]">Install India Transit Atlas</strong> to add it to your desktop or phone home screen.
                </li>
                <li>
                  Cached OpenStreetMap tiles, 2026 fare slabs, and all 12 city profiles stay accessible underground when offline.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] bg-[#141821] hover:bg-[#1D4ED8] text-white text-xs font-semibold rounded-md transition-colors"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-md bg-[#92400E] border border-[#D97706] px-3.5 py-2 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Offline Mode — Using cached maps, fares &amp; city profiles.</span>
    </div>
  );
};
