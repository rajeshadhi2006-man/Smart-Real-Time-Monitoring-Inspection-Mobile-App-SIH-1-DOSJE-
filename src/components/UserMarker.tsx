// ========================================================================
// PROFESSIONAL USER MARKER WITH GOOGLE MAPS API & HEADING ROTATION
// ========================================================================
import React, { useMemo, useState } from 'react';
import { MarkerF, InfoWindowF } from '@react-google-maps/api';
import { UserLocation, MarkerStatus } from '../types/location';
import { getUserMarkerIcon } from '../config/maps';

interface UserMarkerProps {
  user: UserLocation;
  animatedPos?: { lat: number; lng: number; heading: number };
  isSelected: boolean;
  onSelect: (userId: string) => void;
}

const UserMarkerComponent: React.FC<UserMarkerProps> = ({
  user,
  animatedPos,
  isSelected,
  onSelect,
}) => {
  const [isPopupOpen, setIsPopupOpen] = useState(false);

  const lat = animatedPos ? animatedPos.lat : user.latitude;
  const lng = animatedPos ? animatedPos.lng : user.longitude;
  const heading = animatedPos ? animatedPos.heading : user.heading || 0;

  if (typeof lat !== 'number' || typeof lng !== 'number' || isNaN(lat) || isNaN(lng)) {
    return null;
  }

  // Determine visual state
  const status: MarkerStatus = useMemo(() => {
    if (user.accuracy > 50) return 'GPS ERROR';
    if (user.status === 'offline') return 'OFFLINE';
    if (user.last_seen_seconds_ago !== undefined && user.last_seen_seconds_ago > 30) {
      return 'OFFLINE';
    }
    if (user.last_seen_seconds_ago !== undefined && user.last_seen_seconds_ago > 10) {
      return 'RECENT';
    }
    return 'LIVE';
  }, [user.accuracy, user.status, user.last_seen_seconds_ago]);

  const icon = useMemo(() => {
    return getUserMarkerIcon(heading, status, isSelected);
  }, [heading, status, isSelected]);

  const showInfo = isSelected || isPopupOpen;

  return (
    <>
      <MarkerF
        position={{ lat, lng }}
        icon={icon}
        title={`${user.user_id} - ${user.full_name || 'Officer'}`}
        onClick={() => {
          onSelect(user.user_id);
          setIsPopupOpen(true);
        }}
      />

      {showInfo && (
        <InfoWindowF
          position={{ lat, lng }}
          onCloseClick={() => setIsPopupOpen(false)}
          options={{
            pixelOffset: new google.maps.Size(0, -28),
          }}
        >
          <div className="p-2 min-w-[220px] max-w-[280px] text-slate-100 bg-slate-900 rounded-lg font-sans shadow-xl border border-slate-700">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2 mb-2">
              <div>
                <div className="text-xs font-black tracking-wide text-white flex items-center gap-1.5">
                  <span className="font-mono text-blue-400">{user.user_id}</span>
                  {user.full_name && <span className="text-slate-300 font-normal">({user.full_name})</span>}
                </div>
                <span className="text-[10px] text-slate-400">{user.department || 'Field Operations'}</span>
              </div>

              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black tracking-wider uppercase border ${
                  status === 'LIVE'
                    ? 'bg-emerald-950/80 text-emerald-400 border-emerald-500/40'
                    : status === 'RECENT'
                    ? 'bg-amber-950/80 text-amber-400 border-amber-500/40'
                    : status === 'GPS ERROR'
                    ? 'bg-rose-950/80 text-rose-400 border-rose-500/40'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {status}
              </span>
            </div>

            {/* Telemetry Metrics */}
            <div className="grid grid-cols-2 gap-2 text-xs py-1">
              <div className="bg-slate-800/80 p-1.5 rounded-lg border border-slate-700/50">
                <span className="text-[10px] text-slate-400 block">GPS Accuracy</span>
                <span className="font-mono font-bold text-white">±{user.accuracy.toFixed(1)} m</span>
              </div>
              <div className="bg-slate-800/80 p-1.5 rounded-lg border border-slate-700/50">
                <span className="text-[10px] text-slate-400 block">Speed</span>
                <span className="font-mono font-bold text-white">{user.speed.toFixed(1)} km/h</span>
              </div>
            </div>

            {/* Geofence & Coordinates */}
            <div className="space-y-1 mt-1 text-[11px] bg-slate-950/80 p-2 rounded-lg border border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Geofence Status:</span>
                <span
                  className={`font-bold font-mono ${
                    user.is_inside_geofence !== false ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {user.is_inside_geofence !== false ? 'INSIDE' : 'OUTSIDE'}
                </span>
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-1 border-t border-slate-800/60">
                <span>Coordinates:</span>
                <span>
                  {lat.toFixed(5)}, {lng.toFixed(5)}
                </span>
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Heading:</span>
                <span className="font-mono">{Math.round(heading)}° Azimuth</span>
              </div>
            </div>

            {/* Footer Last Updated */}
            <div className="text-[10px] text-slate-400 mt-2 text-right">
              Updated: {user.last_seen_seconds_ago !== undefined ? `${user.last_seen_seconds_ago}s ago` : 'just now'}
            </div>
          </div>
        </InfoWindowF>
      )}
    </>
  );
};

export const UserMarker = React.memo(UserMarkerComponent);
