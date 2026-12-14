import React, { useState, useRef, useEffect } from 'react';
import { Layers, Crosshair, Loader2, Maximize2, Minimize2, Navigation, Compass } from 'lucide-react';

export type GoogleMapLayerType = 'roadmap' | 'satellite' | 'terrain' | 'dark' | 'ROADMAP' | 'SATELLITE' | 'TERRAIN' | 'DARK';

interface GoogleMobileControlsProps {
  mapRef?: React.RefObject<google.maps.Map | null> | { current: google.maps.Map | null };
  mapMode: GoogleMapLayerType;
  onMapModeChange: (mode: any) => void;
  onLocateMe?: () => void;
  isLocating?: boolean;
  hasLocation?: boolean;
  accuracyMeters?: number;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  className?: string;
  showCompass?: boolean;
}

export const GoogleMobileControls: React.FC<GoogleMobileControlsProps> = ({
  mapRef,
  mapMode,
  onMapModeChange,
  onLocateMe,
  isLocating = false,
  hasLocation = false,
  accuracyMeters,
  isFullscreen,
  onToggleFullscreen,
  className = '',
  showCompass = true,
}) => {
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowLayerMenu(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const normalizedMode = String(mapMode).toLowerCase();

  const handleZoom = (delta: number) => {
    if (mapRef?.current) {
      const curZoom = mapRef.current.getZoom() || 15;
      mapRef.current.setZoom(curZoom + delta);
    }
  };

  const layersList = [
    { id: 'roadmap', label: 'Default', desc: 'Google Maps Roadmap', icon: '🗺️', color: 'bg-emerald-50 text-emerald-700 border-emerald-300' },
    { id: 'satellite', label: 'Satellite', desc: 'Google Earth Imagery', icon: '🛰️', color: 'bg-blue-50 text-blue-700 border-blue-300' },
    { id: 'terrain', label: 'Terrain', desc: 'Topography & Elevation', icon: '🏔️', color: 'bg-amber-50 text-amber-700 border-amber-300' },
    { id: 'dark', label: 'Tactical', desc: 'Night Operations Mode', icon: '🌘', color: 'bg-slate-100 text-slate-800 border-slate-300' },
  ];

  return (
    <div
      ref={menuRef}
      className={`absolute z-[1000] flex flex-col items-end gap-2.5 pointer-events-auto select-none ${className}`}
    >
      {/* 1. Floating Layers Button (Official Google Maps Mobile Round Widget) */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setShowLayerMenu(!showLayerMenu)}
          className={`w-10 h-10 rounded-full shadow-lg border flex items-center justify-center transition-all duration-200 active:scale-95 ${
            showLayerMenu
              ? 'bg-blue-50 border-blue-400 text-blue-600 shadow-blue-500/20'
              : 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-700 hover:text-slate-900 shadow-slate-900/10'
          }`}
          title="Change Map Layers (Default, Satellite, Terrain, Dark)"
          aria-label="Map Layers"
        >
          <Layers className="w-5 h-5 text-current" />
        </button>

        {/* Google Maps Mobile Layer Sheet */}
        {showLayerMenu && (
          <div className="absolute right-0 top-12 bg-white text-slate-800 rounded-2xl shadow-2xl border border-slate-200/90 p-3 w-56 z-[1100] animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Map Details
              </span>
              <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                Google Maps
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {layersList.map((layer) => {
                const isSelected = normalizedMode === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => {
                      // Support both uppercase and lowercase callers
                      const isUppercaseCaller = mapMode === 'ROADMAP' || mapMode === 'SATELLITE' || mapMode === 'TERRAIN' || mapMode === 'DARK';
                      onMapModeChange(isUppercaseCaller ? layer.id.toUpperCase() : layer.id);
                      setShowLayerMenu(false);
                    }}
                    className={`flex flex-col items-center p-2 rounded-xl text-center border transition-all ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/80 text-blue-700 shadow-sm font-bold ring-2 ring-blue-500/30'
                        : 'border-slate-200/70 hover:border-slate-300 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="text-xl mb-1">{layer.icon}</span>
                    <span className="text-xs leading-tight font-medium">{layer.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. Floating Compass (Resets map to North) */}
      {showCompass && (
        <button
          type="button"
          onClick={() => {
            if (mapRef?.current) {
              mapRef.current.setHeading(0);
              mapRef.current.setTilt(0);
            }
          }}
          className="w-10 h-10 bg-white hover:bg-slate-50 text-rose-500 rounded-full shadow-lg border border-slate-200/90 flex items-center justify-center transition-all duration-200 active:scale-95"
          title="Compass (Re-center North)"
          aria-label="Compass"
        >
          <Compass className="w-5 h-5 text-rose-500" />
        </button>
      )}

      {/* 3. Floating Locate Me GPS Crosshair (Google Maps Mobile App Blue Target) */}
      {onLocateMe && (
        <div className="relative group">
          <button
            type="button"
            onClick={onLocateMe}
            className={`w-10 h-10 rounded-full shadow-lg border flex items-center justify-center transition-all duration-200 active:scale-95 ${
              hasLocation
                ? 'bg-white hover:bg-blue-50 border-blue-400 text-blue-600 shadow-blue-500/20'
                : 'bg-white hover:bg-slate-50 border-slate-200/90 text-blue-600'
            }`}
            title="Locate device GPS position"
            aria-label="Your Location"
          >
            {isLocating ? (
              <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
            ) : (
              <Crosshair className="w-5 h-5 text-blue-600" />
            )}
          </button>
          {accuracyMeters !== undefined && accuracyMeters > 0 && hasLocation && (
            <div className="absolute right-12 top-2 bg-slate-900/90 text-white text-[10px] font-mono px-2 py-0.5 rounded shadow pointer-events-none whitespace-nowrap opacity-0 group-hover:opacity-100 transition">
              ±{Math.round(accuracyMeters)}m accuracy
            </div>
          )}
        </div>
      )}

      {/* 4. Floating Zoom Controls (+ / - Google Maps Mobile Vertical Pill) */}
      <div className="flex flex-col bg-white rounded-2xl shadow-lg border border-slate-200/90 overflow-hidden divide-y divide-slate-100">
        <button
          type="button"
          onClick={() => handleZoom(1)}
          className="w-10 h-10 hover:bg-slate-50 text-slate-700 hover:text-slate-900 flex items-center justify-center text-lg font-bold transition active:bg-slate-100"
          title="Zoom in"
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => handleZoom(-1)}
          className="w-10 h-10 hover:bg-slate-50 text-slate-700 hover:text-slate-900 flex items-center justify-center text-lg font-bold transition active:bg-slate-100"
          title="Zoom out"
          aria-label="Zoom out"
        >
          −
        </button>
      </div>

      {/* 5. Fullscreen Toggle (Optional) */}
      {onToggleFullscreen && (
        <button
          type="button"
          onClick={onToggleFullscreen}
          className="w-10 h-10 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 rounded-full shadow-lg border border-slate-200/90 flex items-center justify-center transition-all duration-200 active:scale-95"
          title={isFullscreen ? 'Exit Fullscreen' : 'View Fullscreen'}
          aria-label="Toggle Fullscreen"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      )}
    </div>
  );
};

// =========================================================================
// GOOGLE MAPS MOBILE SEARCH PILL
// =========================================================================
interface PlaceHit {
  lat: number;
  lng: number;
  name: string;
}

interface GoogleMobileSearchPillProps {
  placeholder?: string;
  onSelectPlace: (lat: number, lng: number, name: string) => void;
  quickChips?: { label: string; icon?: string; onClick: () => void; active?: boolean }[];
  className?: string;
}

export const GoogleMobileSearchPill: React.FC<GoogleMobileSearchPillProps> = ({
  placeholder = 'Search Google Maps...',
  onSelectPlace,
  quickChips = [],
  className = '',
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceHit[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsFocused(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const executeSearch = async (q: string) => {
    if (!q.trim() || q.trim().length < 2) {
      setResults([]);
      setIsOpen(false);
      return;
    }
    setIsLoading(true);

    // Primary: Google Geocoder if loaded
    if (typeof window !== 'undefined' && (window as any).google?.maps?.Geocoder) {
      try {
        const geocoder = new (window as any).google.maps.Geocoder();
        const res = await geocoder.geocode({ address: q });
        if (res && res.results && res.results.length > 0) {
          const list: PlaceHit[] = res.results.slice(0, 6).map((item: any) => ({
            lat: item.geometry.location.lat(),
            lng: item.geometry.location.lng(),
            name: item.formatted_address,
          }));
          setResults(list);
          setIsOpen(true);
          setIsLoading(false);
          return;
        }
      } catch {}
    }

    // Secondary fallback geocoding
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=6`;
      const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
      if (res.ok) {
        const data = await res.json();
        const list: PlaceHit[] = data.map((item: any) => ({
          lat: parseFloat(item.lat),
          lng: parseFloat(item.lon),
          name: item.display_name,
        }));
        setResults(list);
        setIsOpen(list.length > 0);
      }
    } catch {}
    setIsLoading(false);
  };

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim()) {
      setResults([]);
      setIsOpen(false);
      return;
    }
    debounceRef.current = setTimeout(() => executeSearch(query), 400);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  return (
    <div
      ref={containerRef}
      className={`absolute top-3 left-3 z-[1000] w-[calc(100%-4.5rem)] max-w-sm pointer-events-auto select-none ${className}`}
    >
      {/* Floating White Pill with Google Colors */}
      <div
        className={`flex items-center gap-2.5 bg-white text-slate-800 rounded-full px-3.5 py-2.5 shadow-xl border border-slate-200/90 transition-all ${
          isFocused ? 'ring-2 ring-blue-500 shadow-blue-500/20' : 'hover:shadow-2xl'
        }`}
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 text-blue-500 animate-spin shrink-0" />
        ) : (
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.24v3.15C3.26 21.36 7.33 24 12 24z" />
            <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.24C.45 8.16 0 9.98 0 12s.45 3.84 1.24 5.42l4.04-3.15z" />
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.24 6.58l4.04 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
          </svg>
        )}

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            setIsFocused(true);
            if (results.length > 0) setIsOpen(true);
          }}
          placeholder={placeholder}
          className="flex-1 bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none font-medium min-w-0"
        />

        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setIsOpen(false);
            }}
            className="text-slate-400 hover:text-slate-600 text-xs px-1"
          >
            ✕
          </button>
        )}
      </div>

      {/* Autocomplete Results Dropdown */}
      {isOpen && results.length > 0 && (
        <div className="mt-1.5 bg-white text-slate-800 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-60 overflow-y-auto">
          {results.map((r, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                const shortName = r.name.split(',').slice(0, 2).join(', ');
                setQuery(shortName);
                setIsOpen(false);
                onSelectPlace(r.lat, r.lng, r.name);
              }}
              className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50/70 border-b border-slate-100 last:border-0 flex items-start gap-2.5 transition text-xs"
            >
              <span className="text-base shrink-0 mt-0.5">📍</span>
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 truncate">{r.name.split(',')[0]}</div>
                <div className="text-[11px] text-slate-500 truncate">{r.name}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Quick Action Chips (e.g. "My Location", "Perimeters", etc.) */}
      {quickChips.length > 0 && (
        <div className="flex items-center gap-1.5 mt-2 overflow-x-auto no-scrollbar py-0.5">
          {quickChips.map((chip, idx) => (
            <button
              key={idx}
              type="button"
              onClick={chip.onClick}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 shadow-md border whitespace-nowrap transition-all active:scale-95 ${
                chip.active
                  ? 'bg-blue-600 text-white border-blue-500 shadow-blue-500/20'
                  : 'bg-white/95 hover:bg-white text-slate-700 border-slate-200/80 hover:border-slate-300'
              }`}
            >
              {chip.icon && <span>{chip.icon}</span>}
              <span>{chip.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
