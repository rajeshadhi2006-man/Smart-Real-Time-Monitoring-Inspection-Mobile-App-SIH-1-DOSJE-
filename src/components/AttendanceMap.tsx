// ========================================================================
// ATTENDANCE GEOFENCE GOOGLE MAPS WITH INTERACTIVE DRAWING & NATIVE GPS
// ========================================================================
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  GoogleMap,
  useJsApiLoader,
  CircleF,
  MarkerF,
  InfoWindowF,
} from '@react-google-maps/api';
import { LiveAttendanceRecord } from '../types/location';
import { Crosshair, Move, Loader2, AlertCircle } from 'lucide-react';
import {
  GOOGLE_MAPS_API_KEY,
  MAPS_LIBRARIES,
  DARK_MAP_STYLE,
  createSvgMarkerIcon,
  getStandardMapOptions,
} from '../config/maps';
import { GoogleMobileControls, GoogleMobileSearchPill } from './map/GoogleMobileMapOverlay';

export interface DrawingGeofenceState {
  centerLat: number;
  centerLng: number;
  radius: number;
}

interface AttendanceMapProps {
  records: LiveAttendanceRecord[];
  selectedUserId: string | null;
  onSelectUser: (userId: string) => void;
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  liveDeviceCoords?: { lat: number; lng: number; accuracy: number } | null;
  // Interactive Drawing Mode
  isDrawingMode?: boolean;
  drawingGeofence?: DrawingGeofenceState | null;
  onDrawingChange?: (geo: DrawingGeofenceState) => void;
}

// Attendance user marker SVG icon
function createAttendanceUserIcon(
  user: LiveAttendanceRecord,
  isSelected: boolean
): google.maps.Icon {
  const isPresent = user.status === 'PRESENT';
  const isUncertain = user.gps_status === 'GPS UNCERTAIN';
  const isSignalLost = user.gps_status === 'LOCATION SIGNAL LOST';

  let bgColor = '#10b981';
  let badgeText = isPresent ? '✓' : user.status === 'LEAVE' ? '➔' : '●';

  if (isUncertain) {
    bgColor = '#9333ea';
  } else if (isSignalLost || user.status === 'OUTSIDE') {
    bgColor = '#64748b';
  } else if (user.status === 'LEAVE') {
    bgColor = '#f59e0b';
  }

  const size = isSelected ? 40 : 32;
  const radius = size / 2;

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${radius}" cy="${radius}" r="${radius - 2}" fill="${bgColor}" stroke="#ffffff" stroke-width="2"/>
      <text x="${radius}" y="${radius + 4}" fill="#ffffff" font-family="system-ui, sans-serif" font-size="${isSelected ? 14 : 11}" font-weight="900" text-anchor="middle">${badgeText}</text>
    </svg>
  `;

  return createSvgMarkerIcon({
    svg,
    width: size,
    height: size,
    anchorX: radius,
    anchorY: radius,
  });
}

// Live device GPS icon
function getDeviceGpsIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
      <circle cx="18" cy="18" r="14" fill="#06b6d4" stroke="#ffffff" stroke-width="2.5"/>
      <text x="18" y="22" fill="#ffffff" font-family="system-ui, sans-serif" font-size="10" font-weight="900" text-anchor="middle">GPS</text>
    </svg>
  `;
  return createSvgMarkerIcon({ svg, width: 36, height: 36, anchorX: 18, anchorY: 18 });
}

// Drawing Center Anchor Icon
function getDrawingCenterIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="16" fill="#2563eb" stroke="#ffffff" stroke-width="3"/>
      <circle cx="20" cy="20" r="5" fill="#ffffff"/>
    </svg>
  `;
  return createSvgMarkerIcon({ svg, width: 40, height: 40, anchorX: 20, anchorY: 20 });
}

export const AttendanceMap: React.FC<AttendanceMapProps> = ({
  records,
  selectedUserId,
  onSelectUser,
  onMapClick,
  liveDeviceCoords,
  isDrawingMode = false,
  drawingGeofence = null,
  onDrawingChange,
}) => {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: GOOGLE_MAPS_API_KEY,
    libraries: MAPS_LIBRARIES,
  });

  const [mapMode, setMapMode] = useState<'DARK' | 'ROADMAP' | 'SATELLITE' | 'TERRAIN'>('ROADMAP');
  const [currentGpsCenter, setCurrentGpsCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [activeUserPopupId, setActiveUserPopupId] = useState<string | null>(null);
  const [showDevicePopup, setShowDevicePopup] = useState(false);

  const mapRef = useRef<google.maps.Map | null>(null);

  const onLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
  }, []);

  const onUnmount = useCallback(() => {
    mapRef.current = null;
  }, []);

  // Request browser GPS position
  useEffect(() => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCurrentGpsCenter({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => {},
        { enableHighAccuracy: true, timeout: 6000 }
      );
    }
  }, []);

  // Center coordinate determination
  const selectedRecord = records.find((r) => r.user_id === selectedUserId);
  const targetCoords = useMemo<{ lat: number; lng: number } | null>(() => {
    if (selectedRecord && selectedRecord.latitude && selectedRecord.longitude) {
      return { lat: selectedRecord.latitude, lng: selectedRecord.longitude };
    }
    if (liveDeviceCoords) {
      return { lat: liveDeviceCoords.lat, lng: liveDeviceCoords.lng };
    }
    return currentGpsCenter;
  }, [selectedRecord, liveDeviceCoords, currentGpsCenter]);

  // Center on target coords if selected
  useEffect(() => {
    if (targetCoords && mapRef.current) {
      mapRef.current.panTo(targetCoords);
    }
  }, [targetCoords]);

  const initialCenter = useMemo<{ lat: number; lng: number }>(() => {
    if (targetCoords) return targetCoords;
    if (records.length > 0 && records[0].geofence_center_lat && records[0].geofence_center_lng) {
      return { lat: records[0].geofence_center_lat, lng: records[0].geofence_center_lng };
    }
    if (currentGpsCenter) return currentGpsCenter;
    return { lat: 11.0969, lng: 77.0211 };
  }, [targetCoords, records, currentGpsCenter]);

  // Unique confirmed geofences
  const uniqueGeofences = useMemo(() => {
    return Array.from(
      new Map(
        records.map((r) => [
          `${r.geofence_center_lat}_${r.geofence_center_lng}_${r.geofence_radius}`,
          {
            lat: r.geofence_center_lat,
            lng: r.geofence_center_lng,
            radius: r.geofence_radius,
            name: r.authorized_location,
          },
        ])
      ).values()
    );
  }, [records]);

  // Handle click on map
  const handleMapClick = (e: google.maps.MapMouseEvent) => {
    if (!e.latLng) return;
    const lat = e.latLng.lat();
    const lng = e.latLng.lng();

    if (isDrawingMode && onDrawingChange) {
      const currentRadius = drawingGeofence?.radius || 150;
      onDrawingChange({
        centerLat: lat,
        centerLng: lng,
        radius: currentRadius,
      });
    } else if (onMapClick) {
      onMapClick({ lat, lng });
    }
  };

  // Standardized map options: fixes tile seams and box-by-box zoom loading artifacts
  const mapOptions = useMemo<google.maps.MapOptions>(() => getStandardMapOptions(mapMode), [mapMode]);

  const locateMe = useCallback(() => {
    if ('geolocation' in navigator) {
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setIsLocating(false);
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setCurrentGpsCenter(coords);
          mapRef.current?.panTo(coords);
          mapRef.current?.setZoom(16);
        },
        () => {
          setIsLocating(false);
        },
        { enableHighAccuracy: true }
      );
    }
  }, []);

  const deviceGpsIcon = useMemo(() => (isLoaded ? getDeviceGpsIcon() : undefined), [isLoaded]);
  const drawingCenterIcon = useMemo(() => (isLoaded ? getDrawingCenterIcon() : undefined), [isLoaded]);

  if (loadError) {
    return (
      <div className="w-full h-full min-h-[440px] bg-slate-950 border border-red-800/40 rounded-2xl flex flex-col items-center justify-center p-6 text-center">
        <AlertCircle className="w-10 h-10 text-red-400 mb-3 animate-pulse" />
        <h3 className="text-sm font-bold text-white mb-1">Failed to load Google Maps</h3>
        <p className="text-xs text-slate-400 max-w-sm">
          Please check your connection or Google Maps API key.
        </p>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="w-full h-full min-h-[440px] bg-slate-950 border border-slate-800 rounded-2xl flex flex-col items-center justify-center p-6 text-center">
        <Loader2 className="w-8 h-8 text-blue-500 animate-spin mb-3" />
        <span className="text-xs font-semibold text-slate-300">Loading Attendance Google Maps...</span>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full min-h-[440px] rounded-2xl overflow-hidden border shadow-2xl bg-slate-950 transition-all ${
        isDrawingMode
          ? 'border-blue-500 ring-2 ring-blue-500/40 cursor-crosshair'
          : 'border-slate-800'
      }`}
    >
      {/* Floating Google Maps Mobile Search Pill */}
      <GoogleMobileSearchPill
        placeholder="Search Google Maps location..."
        onSelectPlace={(lat, lng) => {
          mapRef.current?.panTo({ lat, lng });
          mapRef.current?.setZoom(16);
        }}
        quickChips={[
          ...(currentGpsCenter || liveDeviceCoords
            ? [{ label: 'My Location', icon: '📍', onClick: () => locateMe() }]
            : []),
          ...(drawingGeofence
            ? [
                {
                  label: `Boundary ${drawingGeofence.radius}m`,
                  icon: '🛡️',
                  onClick: () => {
                    mapRef.current?.panTo({
                      lat: drawingGeofence.centerLat,
                      lng: drawingGeofence.centerLng,
                    });
                    mapRef.current?.setZoom(16);
                  },
                },
              ]
            : []),
        ]}
      />

      {/* Floating Google Maps Mobile Controls (Layers, Compass, Locate Me, Zoom) */}
      <GoogleMobileControls
        mapRef={mapRef}
        mapMode={mapMode}
        onMapModeChange={(m) => setMapMode(m as any)}
        onLocateMe={locateMe}
        isLocating={isLocating}
        hasLocation={!!(currentGpsCenter || liveDeviceCoords)}
        className="top-4 right-4"
      />

      {/* DRAWING MODE ACTIVE BANNER HUD */}
      {isDrawingMode && (
        <div className="absolute top-14 left-3 right-3 z-[10] bg-blue-950/95 backdrop-blur-md border border-blue-500/60 p-3 rounded-xl shadow-2xl flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top duration-300">
          <div className="flex items-center space-x-2.5 text-xs text-blue-100">
            <span className="p-1.5 bg-blue-500 text-white rounded-lg animate-pulse">
              <Move className="w-4 h-4" />
            </span>
            <div>
              <div className="font-black text-white text-xs flex items-center gap-2">
                <span>INTERACTIVE GEOFENCE DRAW MODE</span>
                <span className="bg-blue-500/30 text-blue-300 text-[10px] px-2 py-0.2 rounded-full border border-blue-400/40">
                  Click to drop center • Drag to reposition • Adjust slider
                </span>
              </div>
              <p className="text-[11px] text-blue-200/80">
                {drawingGeofence ? (
                  <>
                    Center:{' '}
                    <span className="font-mono text-white font-bold">
                      {drawingGeofence.centerLat.toFixed(5)}, {drawingGeofence.centerLng.toFixed(5)}
                    </span>{' '}
                    • Radius:{' '}
                    <span className="font-mono text-amber-300 font-black">
                      {drawingGeofence.radius} meters
                    </span>
                  </>
                ) : (
                  'Click anywhere on the Google Map to drop the geofence perimeter center.'
                )}
              </p>
            </div>
          </div>

          {/* Quick Radius Slider directly in Draw Mode Banner */}
          {drawingGeofence && onDrawingChange && (
            <div className="flex items-center space-x-3 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-700/80">
              <span className="text-[11px] font-bold text-slate-300">Radius:</span>
              <input
                type="range"
                min="30"
                max="1000"
                step="10"
                value={drawingGeofence.radius}
                onChange={(e) =>
                  onDrawingChange({
                    ...drawingGeofence,
                    radius: parseInt(e.target.value),
                  })
                }
                className="w-24 accent-blue-500 cursor-pointer"
              />
              <span className="font-mono font-bold text-amber-300 text-xs w-12 text-right">
                {drawingGeofence.radius}m
              </span>
            </div>
          )}
        </div>
      )}

      {/* Geofence Legend Pill */}
      <div className="absolute bottom-3 left-3 z-[10] bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl px-3 py-2 text-xs shadow-xl flex items-center space-x-3">
        <div className="flex items-center space-x-1.5">
          <span className="w-3 h-3 rounded-full bg-emerald-500/20 border-2 border-emerald-500 inline-block"></span>
          <span className="text-slate-300 text-[11px] font-medium">Authorized Geofence</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block animate-ping"></span>
          <span className="text-emerald-400 text-[11px] font-bold">PRESENT</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block"></span>
          <span className="text-amber-400 text-[11px] font-bold">LEAVE</span>
        </div>
      </div>

      <GoogleMap
        mapContainerStyle={{
          width: '100%',
          height: '100%',
          backgroundColor: mapMode === 'DARK' ? '#090d16' : '#e5e3df',
        }}
        center={initialCenter}
        zoom={16}
        options={mapOptions}
        onClick={handleMapClick}
        onLoad={onLoad}
        onUnmount={onUnmount}
      >
        {/* INTERACTIVE DRAWING OVERLAYS */}
        {isDrawingMode && drawingGeofence && (
          <React.Fragment>
            <CircleF
              center={{ lat: drawingGeofence.centerLat, lng: drawingGeofence.centerLng }}
              radius={drawingGeofence.radius}
              options={{
                strokeColor: '#2563eb',
                strokeOpacity: 0.9,
                strokeWeight: 3,
                fillColor: '#3b82f6',
                fillOpacity: 0.22,
                editable: true,
                draggable: true,
              }}
              onCenterChanged={() => {
                // native circle drag event
              }}
              onRadiusChanged={() => {
                // native circle radius resize event
              }}
            />

            {drawingCenterIcon && (
              <MarkerF
                position={{ lat: drawingGeofence.centerLat, lng: drawingGeofence.centerLng }}
                icon={drawingCenterIcon}
                draggable={true}
                onDragEnd={(e) => {
                  if (e.latLng && onDrawingChange) {
                    onDrawingChange({
                      ...drawingGeofence,
                      centerLat: e.latLng.lat(),
                      centerLng: e.latLng.lng(),
                    });
                  }
                }}
              />
            )}
          </React.Fragment>
        )}

        {/* Live Device Hardware Pin */}
        {liveDeviceCoords && deviceGpsIcon && (
          <React.Fragment>
            <CircleF
              center={{ lat: liveDeviceCoords.lat, lng: liveDeviceCoords.lng }}
              radius={Math.max(5, liveDeviceCoords.accuracy || 10)}
              options={{
                strokeColor: '#06b6d4',
                strokeOpacity: 0.8,
                strokeWeight: 1.5,
                fillColor: '#06b6d4',
                fillOpacity: 0.2,
              }}
            />
            <MarkerF
              position={{ lat: liveDeviceCoords.lat, lng: liveDeviceCoords.lng }}
              icon={deviceGpsIcon}
              onClick={() => setShowDevicePopup(true)}
            />
            {showDevicePopup && (
              <InfoWindowF
                position={{ lat: liveDeviceCoords.lat, lng: liveDeviceCoords.lng }}
                onCloseClick={() => setShowDevicePopup(false)}
                options={{ pixelOffset: new google.maps.Size(0, -18) }}
              >
                <div className="p-2 min-w-[190px] text-xs text-slate-100 bg-slate-900 rounded-lg border border-slate-700 shadow-xl">
                  <div className="font-bold text-cyan-400">Native Device GPS (Active)</div>
                  <div className="text-slate-300 font-mono text-[11px] mt-1">
                    {liveDeviceCoords.lat.toFixed(6)}, {liveDeviceCoords.lng.toFixed(6)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Accuracy: ±{Math.round(liveDeviceCoords.accuracy)}m
                  </div>
                </div>
              </InfoWindowF>
            )}
          </React.Fragment>
        )}

        {/* Confirmed Authorized Geofence Circles */}
        {uniqueGeofences.map((g, idx) => (
          <React.Fragment key={`geo-${idx}`}>
            <CircleF
              center={{ lat: g.lat, lng: g.lng }}
              radius={g.radius}
              options={{
                strokeColor: '#10b981',
                strokeOpacity: 0.8,
                strokeWeight: 2,
                fillColor: '#10b981',
                fillOpacity: 0.12,
              }}
            />
            <CircleF
              center={{ lat: g.lat, lng: g.lng }}
              radius={4}
              options={{
                strokeColor: '#059669',
                strokeOpacity: 1,
                strokeWeight: 2,
                fillColor: '#ffffff',
                fillOpacity: 1,
              }}
            />
          </React.Fragment>
        ))}

        {/* Enrolled Users Markers & Telemetry Popups */}
        {records.map((user) => {
          const uLat = user.latitude || user.geofence_center_lat;
          const uLng = user.longitude || user.geofence_center_lng;
          const isSelected = user.user_id === selectedUserId;
          const isPresent = user.status === 'PRESENT';
          const isUncertain = user.gps_status === 'GPS UNCERTAIN';
          const isSignalLost = user.gps_status === 'LOCATION SIGNAL LOST';

          const icon = createAttendanceUserIcon(user, isSelected);
          const isPopupOpen = activeUserPopupId === user.user_id || isSelected;

          return (
            <React.Fragment key={user.user_id}>
              {user.accuracy && (
                <CircleF
                  center={{ lat: uLat, lng: uLng }}
                  radius={user.accuracy}
                  options={{
                    strokeColor: isUncertain ? '#a855f7' : isPresent ? '#10b981' : '#f59e0b',
                    strokeOpacity: 0.8,
                    strokeWeight: 1,
                    fillColor: isUncertain ? '#a855f7' : isPresent ? '#10b981' : '#f59e0b',
                    fillOpacity: 0.15,
                  }}
                />
              )}

              <MarkerF
                position={{ lat: uLat, lng: uLng }}
                icon={icon}
                title={`${user.name} (${user.user_id})`}
                onClick={() => {
                  onSelectUser(user.user_id);
                  setActiveUserPopupId(user.user_id);
                }}
              />

              {isPopupOpen && (
                <InfoWindowF
                  position={{ lat: uLat, lng: uLng }}
                  onCloseClick={() => setActiveUserPopupId(null)}
                  options={{ pixelOffset: new google.maps.Size(0, -18) }}
                >
                  <div className="p-2 min-w-[210px] text-slate-100 font-sans leading-relaxed bg-slate-900 rounded-lg border border-slate-700 shadow-xl">
                    <div className="flex items-center justify-between border-b border-slate-700 pb-1.5 mb-2">
                      <div>
                        <span className="font-mono font-black text-sm text-blue-400">{user.user_id}</span>
                        <div className="text-xs font-semibold text-slate-200">{user.name}</div>
                      </div>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                          isPresent
                            ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                            : user.status === 'LEAVE'
                            ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                            : 'bg-slate-700 text-slate-300 border-slate-600'
                        }`}
                      >
                        {user.status}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs">
                      <div className="flex items-center justify-between text-slate-300">
                        <span className="text-slate-400">Position:</span>
                        <span className="font-bold text-white">
                          {isPresent ? 'Inside Geofence' : 'Outside Geofence'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-slate-300">
                        <span className="text-slate-400">Accuracy:</span>
                        <span className="font-mono text-cyan-300">{Math.round(user.accuracy)}m</span>
                      </div>

                      {isPresent ? (
                        <>
                          <div className="flex items-center justify-between text-slate-300">
                            <span className="text-slate-400">Entry:</span>
                            <span className="font-mono text-emerald-400 font-bold">
                              {user.entry_time || '--'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-slate-300">
                            <span className="text-slate-400">Duration:</span>
                            <span className="font-mono text-blue-300 font-bold">{user.duration || '--'}</span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center justify-between text-slate-300">
                            <span className="text-slate-400">Exit:</span>
                            <span className="font-mono text-amber-400 font-bold">
                              {user.exit_time || '--'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-slate-300">
                            <span className="text-slate-400">Duration:</span>
                            <span className="font-mono text-blue-300 font-bold">{user.duration || '--'}</span>
                          </div>
                        </>
                      )}

                      <div className="pt-1.5 mt-1.5 border-t border-slate-700/60 flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">GPS Status:</span>
                        <span
                          className={`font-semibold ${
                            isUncertain
                              ? 'text-purple-400'
                              : isSignalLost
                              ? 'text-rose-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          {user.gps_status}
                        </span>
                      </div>
                    </div>
                  </div>
                </InfoWindowF>
              )}
            </React.Fragment>
          );
        })}
      </GoogleMap>
    </div>
  );
};
