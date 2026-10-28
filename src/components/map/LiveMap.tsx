import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  GoogleMap,
  useJsApiLoader,
  CircleF,
  MarkerF,
  InfoWindowF,
  PolylineF,
} from '@react-google-maps/api';
import { MonitoredUser, Geofence, BreadcrumbPoint } from '../../types';
import { formatTimeAgo } from '../../lib/geofence';
import {
  Shield,
  LocateFixed,
  ExternalLink,
  Search,
  X,
  Loader2,
  MapPin,
  Radio,
  AlertCircle,
  Crosshair,
} from 'lucide-react';
import {
  GOOGLE_MAPS_API_KEY,
  MAPS_LIBRARIES,
  DARK_MAP_STYLE,
  DEFAULT_MAP_CENTER,
  getUserMarkerIcon,
  getSearchPinIcon,
  getMyCurrentLocationIcon,
  getGoogleRedPinIcon,
  getGoogleGeofenceCenterPinIcon,
  getStandardMapOptions,
} from '../../config/maps';
import { GoogleMobileControls, GoogleMobileSearchPill } from './GoogleMobileMapOverlay';

// Validate coordinate boundaries to prevent invalid GPS from breaking Google Maps
export function isValidCoordinate(lat?: number, lng?: number): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (isNaN(lat) || isNaN(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

// Configurable marker status thresholds (in seconds)
export function getMarkerStatus(
  lastUpdatedIso?: string,
  liveThresholdSec: number = 30,
  staleThresholdSec: number = 120
): 'LIVE' | 'STALE' | 'OFFLINE' {
  if (!lastUpdatedIso) return 'OFFLINE';
  const diffSec = (Date.now() - new Date(lastUpdatedIso).getTime()) / 1000;
  if (diffSec <= liveThresholdSec) return 'LIVE';
  if (diffSec <= staleThresholdSec) return 'STALE';
  return 'OFFLINE';
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type: string;
  class: string;
}

// =====================================================================
// FLOATING PLACE SEARCH BAR
// =====================================================================
function PlaceSearchBar({
  onSelect,
}: {
  onSelect: (lat: number, lng: number, name: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = useCallback(async (q: string) => {
    if (!q.trim() || q.trim().length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }
    setLoading(true);
    setError('');

    // Primary: Google Maps Geocoder if JS API is loaded
    if (typeof window !== 'undefined' && (window as any).google?.maps?.Geocoder) {
      try {
        const geocoder = new (window as any).google.maps.Geocoder();
        const res = await geocoder.geocode({ address: q });
        if (res && res.results && res.results.length > 0) {
          const mapped: NominatimResult[] = res.results.slice(0, 6).map((item: any, idx: number) => ({
            place_id: idx,
            display_name: item.formatted_address,
            lat: item.geometry.location.lat().toString(),
            lon: item.geometry.location.lng().toString(),
            type: item.types?.[0] || 'location',
            class: 'google_maps',
          }));
          setResults(mapped);
          setOpen(true);
          setSelectedIdx(-1);
          setLoading(false);
          return;
        }
      } catch (gErr) {
        // Fallback to secondary geocoding below
      }
    }

    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=6&addressdetails=0`;
      const res = await fetch(url, {
        headers: { 'Accept-Language': 'en', 'User-Agent': 'SIH-CommandCenter/2.0' },
      });
      if (!res.ok) throw new Error('Network error');
      const data: NominatimResult[] = await res.json();
      setResults(data);
      setOpen(data.length > 0);
      setSelectedIdx(-1);
      if (data.length === 0) setError('No places found. Try a different name.');
    } catch {
      setError('Search failed. Check connection.');
      setOpen(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim()) {
      setResults([]);
      setOpen(false);
      setError('');
      return;
    }
    debounceRef.current = setTimeout(() => search(query), 450);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, search]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setFocused(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const idx = selectedIdx >= 0 ? selectedIdx : 0;
      if (results[idx]) pick(results[idx]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  function pick(r: NominatimResult) {
    const lat = parseFloat(r.lat);
    const lng = parseFloat(r.lon);
    const shortName = r.display_name.split(',').slice(0, 2).join(', ');
    setQuery(shortName);
    setOpen(false);
    onSelect(lat, lng, r.display_name);
  }

  function placeIcon(r: NominatimResult) {
    const t = (r.type || r.class || '').toLowerCase();
    if (t.includes('city') || t.includes('town')) return '🏙️';
    if (t.includes('village') || t.includes('hamlet')) return '🏘️';
    if (t.includes('state') || t.includes('province')) return '🗺️';
    if (t.includes('country')) return '🌏';
    if (t.includes('road') || t.includes('street') || t.includes('highway')) return '🛣️';
    if (t.includes('hospital') || t.includes('clinic')) return '🏥';
    if (t.includes('school') || t.includes('university')) return '🎓';
    if (t.includes('park') || t.includes('forest')) return '🌿';
    if (t.includes('station')) return '🚉';
    return '📍';
  }

  return (
    <div
      ref={containerRef}
      className="absolute top-3 left-1/2 -translate-x-1/2 z-[10] w-full max-w-md px-3 pointer-events-auto"
    >
      <div
        className={`flex items-center gap-2 bg-slate-900/95 backdrop-blur-lg border ${
          focused ? 'border-blue-500 shadow-lg shadow-blue-900/30' : 'border-slate-700'
        } rounded-xl px-3 py-2 transition-all duration-200 shadow-2xl`}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 text-blue-400 animate-spin shrink-0" />
        ) : (
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
        )}
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            setFocused(true);
            if (results.length > 0) setOpen(true);
          }}
          onBlur={() => setFocused(false)}
          onKeyDown={handleKeyDown}
          placeholder="🔍  Search place, city, landmark..."
          className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 outline-none font-sans"
          autoComplete="off"
          spellCheck={false}
        />
        {query && (
          <button
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
              setError('');
              inputRef.current?.focus();
            }}
            className="text-slate-500 hover:text-white transition p-0.5 rounded"
            tabIndex={-1}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <div className="mt-1.5 bg-slate-900/98 backdrop-blur-xl border border-slate-700 rounded-xl overflow-hidden shadow-2xl divide-y divide-slate-800">
          {results.map((r, i) => {
            const shortName = r.display_name.split(',').slice(0, 2).join(', ');
            const context = r.display_name.split(',').slice(2, 4).join(', ');
            return (
              <button
                key={r.place_id}
                onClick={() => pick(r)}
                className={`w-full text-left px-3 py-2.5 flex items-start gap-2.5 transition ${
                  i === selectedIdx
                    ? 'bg-blue-600/30 text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="text-base shrink-0 mt-0.5">{placeIcon(r)}</span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{shortName}</div>
                  {context && <div className="text-[11px] text-slate-500 truncate">{context.trim()}</div>}
                </div>
                <div className="ml-auto shrink-0 flex items-center gap-1 text-[10px] font-mono text-slate-600">
                  <MapPin className="w-3 h-3" />
                  <span>
                    {parseFloat(r.lat).toFixed(3)}, {parseFloat(r.lon).toFixed(3)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {!open && error && query.length >= 2 && !loading && (
        <div className="mt-1.5 bg-slate-900/95 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-slate-400 text-center shadow-xl">
          {error}
        </div>
      )}
    </div>
  );
}

export type TileLayerType = 'dark' | 'satellite' | 'roadmap' | 'terrain';

interface LiveMapProps {
  users: MonitoredUser[];
  geofences: Geofence[];
  selectedUser: MonitoredUser | null;
  onSelectUser: (user: MonitoredUser) => void;
  onOpenDetails: (user: MonitoredUser) => void;
  height?: string;
  defaultCenter?: [number, number];
  routeHistory?: Record<string, BreadcrumbPoint[]>;
}

export const LiveMap: React.FC<LiveMapProps> = ({
  users,
  geofences,
  selectedUser,
  onSelectUser,
  onOpenDetails,
  height = '100%',
  defaultCenter = [20.5937, 78.9629],
  routeHistory,
}) => {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'google-map-script',
    googleMapsApiKey: GOOGLE_MAPS_API_KEY,
    libraries: MAPS_LIBRARIES,
  });

  const [followUser, setFollowUser] = useState(false);
  const [tileLayerType, setTileLayerType] = useState<TileLayerType>('roadmap');

  // Place search state
  const [searchTarget, setSearchTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [searchPin, setSearchPin] = useState<{ lat: number; lng: number; name: string } | null>(null);
  const [activeUserPopupId, setActiveUserPopupId] = useState<string | null>(null);
  const [activeGeoPopupId, setActiveGeoPopupId] = useState<string | null>(null);

  // Real physical user GPS location
  const [myLocation, setMyLocation] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [showMyLocPopup, setShowMyLocPopup] = useState(false);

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

  // Precise location acquisition with multi-tier fallback
  const locateMe = useCallback(() => {
    if (!('geolocation' in navigator)) return;
    setIsLocating(true);

    const applyFix = (lat: number, lng: number, accuracy: number) => {
      setMyLocation({ lat, lng, accuracy });
      setIsLocating(false);
      if (mapRef.current) {
        mapRef.current.panTo({ lat, lng });
        mapRef.current.setZoom(17);
      }
    };

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyFix(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      },
      () => {
        // Fallback for laptops/desktops
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            applyFix(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
          },
          async () => {
            try {
              const res = await fetch('https://ipapi.co/json/');
              if (res.ok) {
                const ipData = await res.json();
                if (ipData.latitude && ipData.longitude) {
                  applyFix(ipData.latitude, ipData.longitude, 1200);
                  return;
                }
              }
            } catch {}
            setIsLocating(false);
          },
          { enableHighAccuracy: false, timeout: 12000 }
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }, []);

  // Auto-center map when user's physical GPS is first acquired
  useEffect(() => {
    if (myLocation && mapRef.current && !hasAutoCenteredRef.current) {
      hasAutoCenteredRef.current = true;
      mapRef.current.panTo({ lat: myLocation.lat, lng: myLocation.lng });
      mapRef.current.setZoom(17);
    }
  }, [myLocation]);

  // Initial locate and active watch
  useEffect(() => {
    locateMe();
    if ('geolocation' in navigator) {
      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          setMyLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          });
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 }
      );
      return () => navigator.geolocation.clearWatch(watchId);
    }
  }, [locateMe]);

  function handlePlaceSelect(lat: number, lng: number, name: string) {
    const target = { lat, lng };
    setSearchTarget(target);
    setSearchPin({ lat, lng, name });
    mapRef.current?.panTo(target);
    mapRef.current?.setZoom(16);
  }

  // Smooth follow user (throttled to 1.5s for 60fps rendering)
  const lastPanTimeRef = useRef<number>(0);
  useEffect(() => {
    if (!mapRef.current || !selectedUser?.current_location) return;
    const { latitude, longitude } = selectedUser.current_location;
    if (!isValidCoordinate(latitude, longitude)) return;

    const now = Date.now();
    if (followUser && now - lastPanTimeRef.current >= 1500) {
      lastPanTimeRef.current = now;
      mapRef.current.panTo({ lat: latitude, lng: longitude });
    }
  }, [selectedUser, followUser]);

  // Initial focus on selected user or first user
  useEffect(() => {
    if (!mapRef.current || !selectedUser?.current_location) return;
    const { latitude, longitude } = selectedUser.current_location;
    if (isValidCoordinate(latitude, longitude)) {
      mapRef.current.panTo({ lat: latitude, lng: longitude });
    }
  }, [selectedUser?.id]);

  const mapInitialCenter = useMemo<{ lat: number; lng: number }>(() => {
    // Prioritize user's own physical device location on the web
    if (myLocation) {
      return { lat: myLocation.lat, lng: myLocation.lng };
    }
    if (
      selectedUser?.current_location &&
      isValidCoordinate(selectedUser.current_location.latitude, selectedUser.current_location.longitude)
    ) {
      return {
        lat: selectedUser.current_location.latitude,
        lng: selectedUser.current_location.longitude,
      };
    }
    if (
      users[0]?.current_location &&
      isValidCoordinate(users[0].current_location.latitude, users[0].current_location.longitude)
    ) {
      return {
        lat: users[0].current_location.latitude,
        lng: users[0].current_location.longitude,
      };
    }
    return { lat: defaultCenter[0], lng: defaultCenter[1] };
  }, [myLocation, selectedUser, users, defaultCenter]);

  // Standardized map options: fixes tile seams and box-by-box zoom loading artifacts
  const mapOptions = useMemo<google.maps.MapOptions>(
    () => getStandardMapOptions(tileLayerType),
    [tileLayerType]
  );

  const searchPinIcon = useMemo(() => (isLoaded ? getGoogleRedPinIcon() : undefined), [isLoaded]);
  const myLocationIcon = useMemo(() => (isLoaded ? getMyCurrentLocationIcon() : undefined), [isLoaded]);

  if (loadError) {
    return (
      <div className="w-full h-full min-h-[450px] bg-slate-950 border border-red-800/40 rounded-xl flex flex-col items-center justify-center p-6 text-center">
        <AlertCircle className="w-10 h-10 text-red-400 mb-3 animate-pulse" />
        <h3 className="text-base font-bold text-white mb-1">Failed to load Google Maps</h3>
        <p className="text-xs text-slate-400 max-w-md">
          Please verify your Google Maps API key or network connection. (Error: {loadError.message})
        </p>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="w-full h-full min-h-[450px] bg-slate-950 border border-slate-800 rounded-xl flex flex-col items-center justify-center p-6 text-center">
        <Loader2 className="w-8 h-8 text-blue-500 animate-spin mb-3" />
        <span className="text-sm font-semibold text-slate-300">Loading Google Maps Telemetry Command...</span>
      </div>
    );
  }

  return (
    <div
      className="relative z-0 w-full h-full rounded-xl overflow-hidden border border-slate-800 shadow-xl"
      style={{ backgroundColor: tileLayerType === 'dark' ? '#090d16' : '#e5e3df' }}
    >
      <GoogleMap
        mapContainerStyle={{
          width: '100%',
          height,
          backgroundColor: tileLayerType === 'dark' ? '#090d16' : '#e5e3df',
        }}
        center={mapInitialCenter}
        zoom={14}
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
                strokeOpacity: 0.75,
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
                    setMyLocation({
                      lat: e.latLng.lat(),
                      lng: e.latLng.lng(),
                      accuracy: 5,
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
                <div className="p-2.5 min-w-[220px] text-xs bg-slate-900 text-slate-100 rounded-lg border border-slate-700 shadow-xl font-sans">
                  <div className="font-bold text-sm text-blue-400 flex items-center justify-between pb-1 border-b border-slate-800 mb-1.5">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-ping"></span>
                      <span>Your Physical Location</span>
                    </span>
                    <span className="text-[10px] font-mono bg-blue-500/20 text-blue-300 px-1.5 py-0.5 rounded border border-blue-500/30">
                      LIVE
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
                    <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-800 font-sans leading-tight">
                      🎯 <strong>Tip:</strong> Drag this blue dot to your exact doorstep or building if Wi-Fi location is slightly off.
                    </p>
                  </div>
                </div>
              </InfoWindowF>
            )}
          </React.Fragment>
        )}

        {/* Geofences Rendering */}
        {geofences.map((geo) => {
          const lat = Number(geo.center_latitude ?? (geo as any).latitude);
          const lng = Number(geo.center_longitude ?? (geo as any).longitude);
          const rad = Number(geo.radius_meters ?? (geo as any).radius ?? 150);

          if (!isValidCoordinate(lat, lng)) return null;

          const hasBreach = users.some(
            (u) =>
              (u.assigned_geofence?.id === geo.id || (u as any).geofence_id === geo.id) &&
              u.geofence_status === 'OUTSIDE'
          );

          const isGeoOpen = activeGeoPopupId === geo.id;

          return (
            <React.Fragment key={geo.id}>
              <CircleF
                center={{ lat, lng }}
                radius={rad}
                options={{
                  strokeColor: hasBreach ? '#ea4335' : '#1a73e8',
                  strokeOpacity: 0.95,
                  strokeWeight: hasBreach ? 2.5 : 2,
                  fillColor: hasBreach ? '#ea4335' : '#4285f4',
                  fillOpacity: hasBreach ? 0.2 : 0.14,
                  clickable: true,
                  zIndex: 10,
                }}
                onClick={() => setActiveGeoPopupId(geo.id)}
              />

              {/* Google Maps Geofence Center Pin Marker */}
              <MarkerF
                position={{ lat, lng }}
                icon={getGoogleGeofenceCenterPinIcon()}
                title={`${geo.name || (geo as any).area_name || 'Operational Geofence'} (${rad}m)`}
                onClick={() => setActiveGeoPopupId(geo.id)}
                zIndex={20}
              />

              {isGeoOpen && (
                <InfoWindowF
                  position={{ lat, lng }}
                  onCloseClick={() => setActiveGeoPopupId(null)}
                  options={{ pixelOffset: new google.maps.Size(0, -10) }}
                >
                  <div className="text-xs space-y-1 bg-slate-900 text-slate-100 p-2 rounded-lg border border-slate-700 shadow-xl min-w-[200px]">
                    <div className="font-bold text-slate-100 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-blue-400" />
                      <span>{geo.name || (geo as any).area_name || 'Operational Geofence'}</span>
                    </div>
                    {geo.description && <p className="text-slate-400 text-[11px]">{geo.description}</p>}
                    <div className="pt-1 border-t border-slate-800 flex justify-between text-[11px] text-slate-300">
                      <span>Radius: {rad}m</span>
                      <span className="font-mono text-emerald-400 font-semibold">Active Perimeter</span>
                    </div>
                  </div>
                </InfoWindowF>
              )}
            </React.Fragment>
          );
        })}

        {/* Monitored Users */}
        {users.map((user) => {
          if (!user.current_location) return null;
          const { latitude, longitude, accuracy, last_updated, heading } = user.current_location;

          if (!isValidCoordinate(latitude, longitude)) return null;

          const isSelected = selectedUser?.id === user.id;
          const pos = { lat: latitude, lng: longitude };
          const markerStatus = getMarkerStatus(last_updated);
          const isOutside = user.geofence_status === 'OUTSIDE';

          const icon = getUserMarkerIcon(
            heading || 0,
            isOutside ? 'OUTSIDE' : markerStatus,
            isSelected
          );

          const isPopupOpen = activeUserPopupId === user.id || isSelected;

          return (
            <React.Fragment key={user.id}>
              {/* Accuracy Circle */}
              {isSelected && accuracy && (
                <CircleF
                  center={pos}
                  radius={accuracy}
                  options={{
                    strokeColor: '#38bdf8',
                    strokeOpacity: 0.8,
                    strokeWeight: 1,
                    fillColor: '#38bdf8',
                    fillOpacity: 0.15,
                  }}
                />
              )}

              <MarkerF
                position={pos}
                icon={icon}
                title={`${user.full_name} (${user.officer_id})`}
                onClick={() => {
                  onSelectUser(user);
                  setActiveUserPopupId(user.id);
                }}
              />

              {isPopupOpen && (
                <InfoWindowF
                  position={pos}
                  onCloseClick={() => setActiveUserPopupId(null)}
                  options={{ pixelOffset: new google.maps.Size(0, -24) }}
                >
                  <div className="min-w-[210px] text-xs space-y-2 p-2 font-sans bg-slate-900 text-slate-100 rounded-lg border border-slate-700 shadow-xl">
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
                      <div>
                        <div className="font-bold text-sm text-white">{user.full_name}</div>
                        <div className="text-[11px] text-blue-400 font-mono">ID: {user.officer_id}</div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          markerStatus === 'LIVE'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : markerStatus === 'STALE'
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        ● {markerStatus}
                      </span>
                    </div>

                    <div className="space-y-1 text-[11px] text-slate-300 font-mono">
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-sans">Latitude:</span>
                        <span className="text-white">{latitude.toFixed(5)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-sans">Longitude:</span>
                        <span className="text-white">{longitude.toFixed(5)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-sans">GPS Accuracy:</span>
                        <span className="text-emerald-400">~{accuracy || 8}m</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400 font-sans">Last Updated:</span>
                        <span className="text-amber-400">{formatTimeAgo(last_updated)}</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex justify-end">
                      <button
                        onClick={() => onOpenDetails(user)}
                        className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-1 px-2.5 rounded text-[11px] flex items-center justify-center gap-1.5 transition shadow"
                      >
                        <span>Inspect Full Telemetry</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </InfoWindowF>
              )}
            </React.Fragment>
          );
        })}

        {/* Real-time Patrol Breadcrumbs Polyline */}
        {selectedUser && routeHistory && (routeHistory[selectedUser.id]?.length ?? 0) > 1 && (
          <PolylineF
            path={routeHistory[selectedUser.id].map((pt) => ({ lat: pt.latitude, lng: pt.longitude }))}
            options={{
              strokeColor: selectedUser.geofence_status === 'OUTSIDE' ? '#ef4444' : '#38bdf8',
              strokeOpacity: 0.9,
              strokeWeight: 3.5,
              geodesic: true,
            }}
          />
        )}

        {/* Search Result Pin Marker */}
        {searchPin && searchPinIcon && (
          <>
            <MarkerF
              position={{ lat: searchPin.lat, lng: searchPin.lng }}
              icon={searchPinIcon}
              onClick={() => {}}
            />
            <InfoWindowF
              position={{ lat: searchPin.lat, lng: searchPin.lng }}
              onCloseClick={() => setSearchPin(null)}
              options={{ pixelOffset: new google.maps.Size(0, -18) }}
            >
              <div className="min-w-[180px] text-xs p-2 bg-slate-900 text-slate-100 rounded-lg border border-slate-700 shadow-xl">
                <div className="font-bold text-sm text-white flex items-center gap-1.5 mb-1">
                  <MapPin className="w-3.5 h-3.5 text-blue-400" />
                  Search Result
                </div>
                <div className="text-slate-300 text-[11px] leading-relaxed">
                  {searchPin.name.split(',').slice(0, 3).join(', ')}
                </div>
                <div className="mt-1.5 pt-1.5 border-t border-slate-800 font-mono text-[10px] text-slate-500">
                  {searchPin.lat.toFixed(5)}, {searchPin.lng.toFixed(5)}
                </div>
                <button
                  onClick={() => {
                    setMyLocation({ lat: searchPin.lat, lng: searchPin.lng, accuracy: 5 });
                    mapRef.current?.panTo({ lat: searchPin.lat, lng: searchPin.lng });
                    mapRef.current?.setZoom(17);
                    setSearchPin(null);
                  }}
                  className="mt-2 w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-1 px-2 rounded text-[11px] flex items-center justify-center gap-1.5 transition shadow"
                >
                  <Crosshair className="w-3 h-3" />
                  <span>Set as My Exact Location</span>
                </button>
                <button
                  onClick={() => setSearchPin(null)}
                  className="mt-1.5 w-full text-center text-[11px] text-slate-400 hover:text-red-400 transition"
                >
                  ✕ Remove pin
                </button>
              </div>
            </InfoWindowF>
          </>
        )}
      </GoogleMap>

      {/* Floating Google Maps Mobile Search Pill (Google 'G' branding + Quick Action Chips) */}
      <GoogleMobileSearchPill
        placeholder="Search Google Maps or pinpoint area..."
        onSelectPlace={handlePlaceSelect}
        quickChips={[
          ...(myLocation ? [{ label: 'My Location', icon: '📍', onClick: () => locateMe() }] : []),
          ...(selectedUser
            ? [
                {
                  label: followUser ? 'Tracking Locked' : 'Follow Officer',
                  icon: '🎯',
                  active: followUser,
                  onClick: () => setFollowUser(!followUser),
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
                  label: `${users.length} Field Unit${users.length > 1 ? 's' : ''}`,
                  icon: '👤',
                  onClick: () => {
                    const firstUser = users[0];
                    if (
                      mapRef.current &&
                      firstUser?.current_location &&
                      isValidCoordinate(firstUser.current_location.latitude, firstUser.current_location.longitude)
                    ) {
                      mapRef.current.panTo({
                        lat: firstUser.current_location.latitude,
                        lng: firstUser.current_location.longitude,
                      });
                      mapRef.current.setZoom(16);
                    }
                  },
                },
              ]
            : []),
        ]}
      />

      {/* Floating Google Maps Mobile Phone Controls (Layers, Compass, Locate Me, Zoom) */}
      <GoogleMobileControls
        mapRef={mapRef}
        mapMode={tileLayerType}
        onMapModeChange={(mode) => setTileLayerType(String(mode).toLowerCase() as TileLayerType)}
        onLocateMe={locateMe}
        isLocating={isLocating}
        hasLocation={!!myLocation}
        accuracyMeters={myLocation?.accuracy}
        className="top-4 right-4"
      />

      {/* Selected Unit Real-time HUD Telemetry Badge */}
      {selectedUser?.current_location && (
        <div className="absolute bottom-3 left-3 z-[10] bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl p-2.5 shadow-2xl text-xs flex items-center gap-3">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></div>
          <div>
            <div className="font-bold text-white flex items-center gap-1.5">
              <span>{selectedUser.full_name}</span>
              <span className="text-[10px] font-mono text-blue-400">({selectedUser.officer_id})</span>
            </div>
            <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2 mt-0.5">
              <span>Lat: {selectedUser.current_location.latitude.toFixed(5)}</span>
              <span>•</span>
              <span>Lng: {selectedUser.current_location.longitude.toFixed(5)}</span>
              <span>•</span>
              <span className="text-amber-400 font-bold">
                {((selectedUser.current_location.speed || 0) * 3.6).toFixed(1)} km/h
              </span>
              <span>•</span>
              <span className="text-emerald-400">HDG: {selectedUser.current_location.heading || 0}°</span>
            </div>
          </div>
        </div>
      )}

      {/* Legend Overlay */}
      <div className="absolute top-16 left-3 z-[10] bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-lg px-3 py-1.5 text-xs shadow-xl hidden sm:flex items-center space-x-3">
        <div className="flex items-center space-x-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <span className="text-slate-300 font-medium">● LIVE (&lt;30s)</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
          <span className="text-amber-400 font-medium">● STALE</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-slate-500"></span>
          <span className="text-slate-400 font-medium">● OFFLINE</span>
        </div>
      </div>

      {/* Awaiting Real GNSS Signal Overlay */}
      {users.length === 0 && (
        <div className="absolute inset-0 z-[10] flex flex-col items-center justify-center bg-slate-950/75 backdrop-blur-sm p-6 text-center">
          <div className="p-3 bg-blue-500/10 border border-blue-500/30 rounded-2xl text-blue-400 mb-3 animate-pulse">
            <Radio className="w-8 h-8" />
          </div>
          <h3 className="text-sm font-bold text-white mb-1">
            Awaiting Real-Time GNSS / GPS Satellite Signal
          </h3>
          <p className="text-xs text-slate-400 max-w-sm mb-3">
            Please click <strong>"Allow"</strong> when prompted for location access, or click{' '}
            <strong className="text-blue-400">"📱 Connect Phone GPS"</strong> above to stream telemetry
            live from your smartphone.
          </p>
          <div className="text-[11px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/80 px-3 py-1 rounded-full animate-pulse">
            Google Maps Engine Listening on WebSocket...
          </div>
        </div>
      )}
    </div>
  );
};
