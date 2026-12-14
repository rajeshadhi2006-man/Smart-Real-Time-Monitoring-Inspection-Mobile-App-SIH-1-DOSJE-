// ========================================================================
// GEOFENCE VISUALIZATION COMPONENT (GOOGLE MAPS)
// ========================================================================
import React, { useState } from 'react';
import { CircleF, MarkerF, InfoWindowF } from '@react-google-maps/api';
import { CircularGeofence } from '../types/location';
import { ShieldCheck } from 'lucide-react';
import { getGoogleGeofenceCenterPinIcon } from '../config/maps';

interface GeofenceProps {
  geofence: CircularGeofence;
}

const GeofenceOverlayComponent: React.FC<GeofenceProps> = ({ geofence }) => {
  const [showPopup, setShowPopup] = useState(false);

  const lat = Number(geofence.center_latitude ?? (geofence as any).latitude);
  const lng = Number(geofence.center_longitude ?? (geofence as any).longitude);
  const radius = Number(geofence.radius_meters ?? (geofence as any).radius ?? 150);

  if (isNaN(lat) || isNaN(lng) || !lat || !lng) {
    return null;
  }

  const center = { lat, lng };

  return (
    <>
      {/* Official Google Maps Mobile Blue Radius Boundary */}
      <CircleF
        center={center}
        radius={radius}
        options={{
          strokeColor: '#1a73e8', // Official Google Maps Blue
          strokeOpacity: 0.95,
          strokeWeight: 2.5,
          fillColor: '#4285f4', // Google Blue Fill
          fillOpacity: 0.16,
          clickable: true,
          zIndex: 10,
        }}
        onClick={() => setShowPopup(true)}
      />

      {/* Center Place Pin Marker (like on Google Maps app) */}
      <MarkerF
        position={center}
        icon={getGoogleGeofenceCenterPinIcon()}
        title={`${geofence.name} (Radius: ${radius}m)`}
        onClick={() => setShowPopup(true)}
        zIndex={20}
      />

      {showPopup && (
        <InfoWindowF
          position={center}
          onCloseClick={() => setShowPopup(false)}
          options={{
            pixelOffset: new google.maps.Size(0, -10),
          }}
        >
          <div className="p-2 min-w-[200px] max-w-[260px] text-slate-100 bg-slate-900 rounded-lg font-sans text-xs border border-slate-700 shadow-xl">
            <div className="flex items-center space-x-2 border-b border-slate-700/80 pb-1.5 mb-1.5">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="font-bold text-white text-xs truncate">{geofence.name}</span>
            </div>

            <div className="space-y-1 text-[11px] text-slate-300">
              <div>
                <span className="text-slate-400">Department:</span> {geofence.department || 'Command Center'}
              </div>
              <div>
                <span className="text-slate-400">Radius:</span>{' '}
                <span className="font-mono font-bold text-blue-400">{geofence.radius_meters}m</span>
              </div>
              {geofence.description && (
                <p className="text-[10px] text-slate-400 mt-1 italic">{geofence.description}</p>
              )}
            </div>
          </div>
        </InfoWindowF>
      )}
    </>
  );
};

export const GeofenceOverlay = React.memo(GeofenceOverlayComponent);
