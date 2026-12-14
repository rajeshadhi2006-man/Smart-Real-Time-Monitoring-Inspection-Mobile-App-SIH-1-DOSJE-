// ========================================================================
// GOOGLE MAPS FULL-SCREEN INTERACTIVE MAP WITH SATELLITE & TACTICAL MODES
// ========================================================================
import React, { useEffect, useMemo, useState, useRef, useCallback } from 'react';
import {
  GoogleMap,
  useJsApiLoader,
  CircleF,
  PolylineF,
  MarkerF,
  InfoWindowF,
} from '@react-google-maps/api';
import { UserLocation, CircularGeofence, LocationBreadcrumb } from '../types/location';
import { UserMarker } from './UserMarker';
import { GeofenceOverlay } from './Geofence';
import { Maximize2, Minimize2, Loader2, AlertCircle, Crosshair } from 'lucide-react';
import {
  GOOGLE_MAPS_API_KEY,
  MAPS_LIBRARIES,
  DARK_MAP_STYLE,
  DEFAULT_MAP_CENTER,
  getStartBadgeIcon,
  getCurrentBadgeIcon,
  getMyCurrentLocationIcon,
  getGoogleRedPinIcon,
  getStandardMapOptions,
} from '../config/maps';
import { GoogleMobileControls, GoogleMobileSearchPill } from './map/GoogleMobileMapOverlay';

interface LiveMapProps {
  users: UserLocation[];
  animatedCoords: Record<string, { lat: number; lng: number; heading: number }>;
  historyMap: Map<string, LocationBreadcrumb[]>;
  geofences: CircularGeofence[];
  selectedUserId: string | null;
  onSelectUser: (userId: string) => void;
  isLiveTracking: boolean;
  showRoute: boolean;
}

export type GoogleMapMode = 'SATELLITE' | 'DARK' | 'ROADMAP' | 'TERRAIN';

export const LiveMap: React.FC<LiveMapProps> = ({
  users,
  animatedCoords,
  historyMap,
  geofences,
  selectedUserId,
  onSelectUser,
  isLiveTracking,
  showRoute,
}) => {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: GOOGLE_MAPS_API_KEY,
    libraries: MAPS_LIBRARIES,
  });

  const [mapMode, setMapMode] = useState<GoogleMapMode>('ROADMAP');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [myLocation, setMyLocation] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
    speed?: number;
  } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [showMyLocPopup, setShowMyLocPopup] = useState(false);

  const [activePinPopup, setActivePinPopup] = useState<{
    type: 'start' | 'current';
    userId: string;
    point: LocationBreadcrumb;
  } | null>(null);
  const [searchPin, setSearchPin] = useState<{ lat: number; lng: number; name: string } | null>(null);

  const mapRef = useRef<google.maps.Map | null>(null);
  const hasAutoCenteredRef = useRef<boolean>(false);

  const onLoad = useCallback((map: google.maps.Map) => {
    mapRef.current = map;
    if (myLocation) {
      map.panTo({ lat: myLocation.lat, lng: myLocation.lng });
      map.setZoom(17);
      hasAutoCenteredRef.current = true;
    }
  }, [myLocation]);

  const onUnmount = useCallback(() => {
    mapRef.current = null;
  }, []);

  // High-precision locate function
  const locateMe = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setLocError('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    setLocError(null);

    const applyFix = (lat: number, lng: number, accuracy: number, speed = 0) => {
      const coords = { lat, lng, accuracy, speed };
      setMyLocation(coords);
      setIsLocating(false);
      if (mapRef.current) {
        mapRef.current.panTo({ lat, lng });
        mapRef.current.setZoom(17);
      }
    };

    // Try high accuracy GPS hardware first
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyFix(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy,
          pos.coords.speed !== null ? Math.round(pos.coords.speed * 3.6) : 0
        );
      },
      (err) => {
        console.warn('[Geolocation] High accuracy failed, trying network fallback:', err.message);
        // Fallback to network/cell/wifi if GPS hardware timed out
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            applyFix(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, 0);
          },
          async (err2) => {
            // Tier 3 fallback: IP geolocation so map is at least in user's city/area
            try {
              const res = await fetch('https://ipapi.co/json/');
              if (res.ok) {
                const ipData = await res.json();
                if (ipData.latitude && ipData.longitude) {
                  applyFix(ipData.latitude, ipData.longitude, 1200, 0);
                  return;
                }
              }
            } catch {}

            setIsLocating(false);
            setLocError(
              err2.code === 1
                ? 'Location permission denied. Please click the site settings icon in your browser address bar and choose "Allow" for Location.'
                : 'Unable to acquire location fix. Please verify device location settings are enabled.'
            );
          },
          { enableHighAccuracy: false, timeout: 12000 }
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, []);

  // Auto-pan to user's real location when acquired
  useEffect(() => {
    if (myLocation && mapRef.current && !hasAutoCenteredRef.current) {
      hasAutoCenteredRef.current = true;
      mapRef.current.panTo({ lat: myLocation.lat, lng: myLocation.lng });
      mapRef.current.setZoom(17);
    }
  }, [myLocation]);

  // Request high-precision browser GPS on mount and start active watch
  useEffect(() => {
    locateMe();

    if ('geolocation' in navigator) {
      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          setMyLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            speed: pos.coords.speed !== null ? Math.round(pos.coords.speed * 3.6) : 0,
          });
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }
      );

      return () => {
        navigator.geolocation.clearWatch(watchId);
      };
    }
  }, [locateMe]);

  // Center resolution: Prioritize user's own real location if available
  const defaultCenter = useMemo<{ lat: number; lng: number }>(() => {
    if (myLocation) {
      return { lat: myLocation.lat, lng: myLocation.lng };
    }
    if (users.length > 0 && users[0].latitude && users[0].longitude) {
      return { lat: users[0].latitude, lng: users[0].longitude };
    }
    if (geofences.length > 0 && geofences[0].center_latitude && geofences[0].center_longitude) {
      return { lat: geofences[0].center_latitude, lng: geofences[0].center_longitude };
    }
    return DEFAULT_MAP_CENTER;
  }, [myLocation, users, geofences]);

  // Smooth follow selected user (throttled to 1.5s to keep Google Maps rendering at 60fps)
  const lastPanTimeRef = useRef<number>(0);
  useEffect(() => {
    if (!mapRef.current || !selectedUserId || !isLiveTracking) return;

    const now = Date.now();
    if (now - lastPanTimeRef.current < 1500) return;

    const animPos = animatedCoords[selectedUserId];
    if (animPos) {
      lastPanTimeRef.current = now;
      mapRef.current.panTo({ lat: animPos.lat, lng: animPos.lng });
    } else {
      const user = users.find((u) => u.user_id === selectedUserId);
      if (user && user.latitude && user.longitude) {
        lastPanTimeRef.current = now;
        mapRef.current.panTo({ lat: user.latitude, lng: user.longitude });
      }
    }
  }, [selectedUserId, isLiveTracking, animatedCoords, users]);

  // Map options based on mode - optimized to eliminate box-by-box artifacts on zoom
  const mapOptions = useMemo<google.maps.MapOptions>(() => getStandardMapOptions(mapMode), [mapMode]);

  const startPinIcon = useMemo(() => (isLoaded ? getStartBadgeIcon() : undefined), [isLoaded]);
  const currentPinIcon = useMemo(() => (isLoaded ? getCurrentBadgeIcon() : undefined), [isLoaded]);
  const myLocationIcon = useMemo(() => (isLoaded ? getMyCurrentLocationIcon() : undefined), [isLoaded]);

  if (loadError) {
    return (
      <div className="w-full h-full min-h-[500px] bg-slate-950 border border-red-800/40 rounded-xl flex flex-col items-center justify-center p-6 text-center">
        <AlertCircle className="w-10 h-10 text-red-400 mb-3 animate-pulse" />
        <h3 className="text-base font-bold text-white mb-1">Failed to load Google Maps</h3>
        <p className="text-xs text-slate-400 max-w-md">
          Please check your API key or network connection. (Error: {loadError.message})
        </p>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="w-full h-full min-h-[500px] bg-slate-950 border border-slate-800 rounded-xl flex flex-col items-center justify-center p-6 text-center">
        <Loader2 className="w-8 h-8 text-blue-500 animate-spin mb-3" />
        <span className="text-sm font-semibold text-slate-300">Loading Google Maps Command Center...</span>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full min-h-[500px] overflow-hidden ${
        isFullscreen ? 'fixed inset-0 z-[2000]' : ''
      }`}
      style={{ backgroundColor: mapMode === 'DARK' ? '#090d16' : '#e5e3df' }}
    >
      <GoogleMap
        mapContainerStyle={{
          width: '100%',
          height: '100%',
          minHeight: '500px',
          backgroundColor: mapMode === 'DARK' ? '#090d16' : '#e5e3df',
        }}
        center={defaultCenter}
        zoom={16}
        options={mapOptions}
        onLoad={onLoad}
        onUnmount={onUnmount}
      >
        {/* Real User's Live Device Location (Pulsing Blue Dot + Accuracy Halo) */}
        {myLocation && (
          <React.Fragment>
            <CircleF
              center={{ lat: myLocation.lat, lng: myLocation.lng }}
              radius={Math.max(8, myLocation.accuracy)}
              options={{
                strokeColor: '#3b82f6',
                strokeOpacity: 0.7,
                strokeWeight: 1.5,
                fillColor: '#3b82f6',
                fillOpacity: 0.14,
              }}
            />

            {myLocationIcon && (
              <MarkerF
                position={{ lat: myLocation.lat, lng: myLocation.lng }}
                icon={myLocationIcon}
                zIndex={9999}
                draggable={true}
                title="Your Current Location (Drag to calibrate exact spot)"
                onDragEnd={(e) => {
                  if (e.latLng) {
                    const newLat = e.latLng.lat();
                    const newLng = e.latLng.lng();
                    setMyLocation({
                      lat: newLat,
                      lng: newLng,
                      accuracy: 5,
                      speed: 0,
                    });
                  }
                }}
                onClick={() => setShowMyLocPopup(true)}
              />
            )}

            {showMyLocPopup && (
              <InfoWindowF
                position={{ lat: myLocation.lat, lng: myLocation.lng }}
                onCloseClick={() => setShowMyLocPopup(false)}
                options={{ pixelOffset: new google.maps.Size(0, -18) }}
              >
                <div className="p-2.5 min-w-[230px] text-xs bg-slate-900 text-slate-100 rounded-lg border border-slate-700 shadow-xl font-sans">
                  <div className="font-bold text-sm text-blue-400 flex items-center justify-between gap-1.5 mb-1.5 pb-1 border-b border-slate-800">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping"></span>
                      <span>Your Physical Location</span>
                    </span>
                    <span className="text-[10px] font-mono bg-blue-500/20 text-blue-300 px-1.5 py-0.5 rounded border border-blue-500/30">
                      LIVE FIX
                    </span>
                  </div>
                  <div className="space-y-1 font-mono text-[11px] text-slate-300">
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">Latitude:</span>
                      <span className="text-white font-bold">{myLocation.lat.toFixed(6)}°</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 font-sans">Longitude:</span>
                      <span className="text-white font-bold">{myLocation.lng.toFixed(6)}°</span>
                    </div>
                    <div className="text-emerald-400 font-sans text-[11px] pt-1 border-t border-slate-800 flex justify-between">
                      <span>GPS Accuracy:</span>
                      <span className="font-bold font-mono">±{Math.round(myLocation.accuracy)}m</span>
                    </div>
                    <div className="pt-2 border-t border-slate-800">
                      <p className="text-[10px] text-slate-400 font-sans leading-tight">
                        🎯 <strong>Tip:</strong> Drag this blue marker to your exact doorstep or building to pinpoint location.
                      </p>
                    </div>
                  </div>
                </div>
              </InfoWindowF>
            )}
          </React.Fragment>
        )}

        {/* Circular Geofences */}
        {geofences.map((geo) => (
          <GeofenceOverlay key={geo.id} geofence={geo} />
        ))}

        {/* Route History Breadcrumbs */}
        {showRoute &&
          Array.from(historyMap.entries()).map(([userId, history]) => {
            if (!history || history.length < 2) return null;
            const isSelected = selectedUserId === userId || (!selectedUserId && users.length === 1);
            const path = history.map((h) => ({ lat: h.latitude, lng: h.longitude }));

            const startPoint = history[0];
            const endPoint = history[history.length - 1];

            return (
              <React.Fragment key={`route-${userId}`}>
                <PolylineF
                  path={path}
                  options={{
                    strokeColor: isSelected ? '#2563eb' : '#64748b',
                    strokeOpacity: isSelected ? 0.95 : 0.45,
                    strokeWeight: isSelected ? 5 : 3,
                    geodesic: true,
                  }}
                />

                {/* START Pin Badge */}
                {isSelected && startPinIcon && (
                  <MarkerF
                    position={path[0]}
                    icon={startPinIcon}
                    onClick={() => setActivePinPopup({ type: 'start', userId, point: startPoint })}
                  />
                )}

                {/* CURRENT Pin Badge */}
                {isSelected && currentPinIcon && (
                  <MarkerF
                    position={path[path.length - 1]}
                    icon={currentPinIcon}
                    onClick={() => setActivePinPopup({ type: 'current', userId, point: endPoint })}
                  />
                )}
              </React.Fragment>
            );
          })}

        {/* START / CURRENT InfoWindow */}
        {activePinPopup && (
          <InfoWindowF
            position={{ lat: activePinPopup.point.latitude, lng: activePinPopup.point.longitude }}
            onCloseClick={() => setActivePinPopup(null)}
            options={{ pixelOffset: new google.maps.Size(0, -20) }}
          >
            <div className="p-2 min-w-[200px] text-xs font-mono text-slate-100 bg-slate-900 rounded-lg border border-slate-700 shadow-xl">
              <strong
                className={`font-sans block text-xs ${
                  activePinPopup.type === 'start' ? 'text-emerald-400' : 'text-blue-400'
                }`}
              >
                {activePinPopup.type === 'start' ? 'Patrol Origin (START)' : 'Latest Fix (CURRENT)'}
              </strong>
              <div className="text-[11px] text-slate-300 mt-1">
                User: <span className="font-bold text-white">{activePinPopup.userId}</span>
              </div>
              {activePinPopup.point.speed !== undefined && (
                <div className="text-[10px] text-slate-400">Speed: {activePinPopup.point.speed} km/h</div>
              )}
              <div className="text-[10px] text-slate-400">
                Time:{' '}
                {activePinPopup.point.timestamp
                  ? new Date(activePinPopup.point.timestamp).toLocaleTimeString()
                  : 'N/A'}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                Coords: {activePinPopup.point.latitude.toFixed(5)}, {activePinPopup.point.longitude.toFixed(5)}
              </div>
            </div>
          </InfoWindowF>
        )}

        {/* Accuracy Circles around users */}
        {users.map((user) => {
          const animPos = animatedCoords[user.user_id];
          const lat = animPos ? animPos.lat : user.latitude;
          const lng = animPos ? animPos.lng : user.longitude;
          const accuracy = user.accuracy || 5;

          if (
            typeof lat !== 'number' ||
            typeof lng !== 'number' ||
            isNaN(lat) ||
            isNaN(lng) ||
            user.status === 'offline' ||
            accuracy > 100
          )
            return null;

          return (
            <CircleF
              key={`accuracy-${user.user_id}`}
              center={{ lat, lng }}
              radius={accuracy}
              options={{
                strokeColor: user.user_id === selectedUserId ? '#3b82f6' : '#10b981',
                strokeOpacity: 0.8,
                strokeWeight: 1,
                fillColor: user.user_id === selectedUserId ? '#3b82f6' : '#10b981',
                fillOpacity: 0.08,
              }}
            />
          );
        })}

        {/* Geofence Perimeter Boundaries */}
        {geofences.map((geo) => (
          <GeofenceOverlay key={geo.id} geofence={geo} />
        ))}

        {/* Live User Markers */}
        {users.map((user) => (
          <UserMarker
            key={user.user_id}
            user={user}
            animatedPos={animatedCoords[user.user_id]}
            isSelected={selectedUserId === user.user_id}
            onSelect={onSelectUser}
          />
        ))}
        {/* Search Result Drop Pin Marker (Official Google Red Pin) */}
        {searchPin && (
          <MarkerF
            position={{ lat: searchPin.lat, lng: searchPin.lng }}
            icon={getGoogleRedPinIcon()}
            title={searchPin.name}
            zIndex={999}
          />
        )}
      </GoogleMap>

      {/* Floating Google Maps Mobile Search Pill (Google 'G' branding + Quick Action Chips) */}
      <GoogleMobileSearchPill
        placeholder="Search Google Maps or pinpoint area..."
        onSelectPlace={(lat, lng, name) => {
          setSearchPin({ lat, lng, name });
          if (mapRef.current) {
            mapRef.current.panTo({ lat, lng });
            mapRef.current.setZoom(16);
          }
        }}
        quickChips={[
          ...(myLocation
            ? [
                {
                  label: 'My Location',
                  icon: '📍',
                  onClick: () => locateMe(),
                },
              ]
            : []),
          ...(geofences.length > 0
            ? [
                {
                  label: `${geofences.length} Geofence${geofences.length > 1 ? 's' : ''}`,
                  icon: '🛡️',
                  onClick: () => {
                    const firstGeo = geofences[0];
                    const lat = Number(firstGeo.center_latitude ?? (firstGeo as any).latitude);
                    const lng = Number(firstGeo.center_longitude ?? (firstGeo as any).longitude);
                    if (mapRef.current && lat && lng) {
                      mapRef.current.panTo({ lat, lng });
                      mapRef.current.setZoom(16);
                    }
                  },
                },
              ]
            : []),
          ...(users.length > 0
            ? [
                {
                  label: `${users.length} Active Unit${users.length > 1 ? 's' : ''}`,
                  icon: '👤',
                  onClick: () => {
                    const firstUser = users[0];
                    if (mapRef.current && firstUser?.latitude && firstUser?.longitude) {
                      mapRef.current.panTo({ lat: firstUser.latitude, lng: firstUser.longitude });
                      mapRef.current.setZoom(16);
                    }
                  },
                },
              ]
            : []),
        ]}
      />

      {/* Floating Google Maps Mobile Phone Controls (Layers, Compass, Locate Me, Zoom, Fullscreen) */}
      <GoogleMobileControls
        mapRef={mapRef}
        mapMode={mapMode}
        onMapModeChange={(mode) => setMapMode(mode as GoogleMapMode)}
        onLocateMe={locateMe}
        isLocating={isLocating}
        hasLocation={!!myLocation}
        accuracyMeters={myLocation?.accuracy}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((f) => !f)}
        className="top-4 right-4"
      />

      {/* Location Error Toast */}
      {locError && (
        <div className="absolute top-20 right-4 z-[1000] bg-rose-950/95 backdrop-blur-md border border-rose-600/70 p-2.5 rounded-xl shadow-2xl text-xs text-rose-200 max-w-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="text-[11px] leading-tight">{locError}</div>
        </div>
      )}
    </div>
  );
};
