import { Libraries } from '@react-google-maps/api';

export const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) ||
  'AIzaSyCw58ddzKdINAQHjk5Pn7Q2M_aocc7_C00';

export const MAPS_LIBRARIES: Libraries = ['places', 'geometry', 'drawing'];

export const DEFAULT_MAP_CENTER = { lat: 20.5937, lng: 78.9629 }; // India Center default

// Sleek dark tactical map style matching National Command Center dark palette
export const DARK_MAP_STYLE: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#090d16' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#090d16' }, { weight: 3 }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#94a3b8' }] },
  {
    featureType: 'administrative.country',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#334155' }],
  },
  {
    featureType: 'administrative.province',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#1e293b' }],
  },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#e2e8f0' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#64748b' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#0d1f2d' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#475569' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#141e33' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#0b1120' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#64748b' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#1e293b' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#0f172a' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#cbd5e1' }],
  },
  {
    featureType: 'transit',
    elementType: 'geometry',
    stylers: [{ color: '#141e33' }],
  },
  {
    featureType: 'transit.station',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#94a3b8' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#030712' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#475569' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#030712' }],
  },
];

// Helper to generate SVG Data URI icons for Google Maps
export function createSvgMarkerIcon({
  svg,
  width,
  height,
  anchorX = width / 2,
  anchorY = height / 2,
}: {
  svg: string;
  width: number;
  height: number;
  anchorX?: number;
  anchorY?: number;
}): google.maps.Icon {
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(width, height),
    anchor: new google.maps.Point(anchorX, anchorY),
  };
}

// User marker SVG icon cache to avoid memory allocations and URI encoding overhead
const markerIconCache = new Map<string, google.maps.Icon>();

// User marker SVG icon with direction arrow and status color
export function getUserMarkerIcon(
  heading: number = 0,
  status: 'LIVE' | 'RECENT' | 'STALE' | 'OFFLINE' | 'GPS ERROR' | 'OUTSIDE' = 'LIVE',
  isSelected: boolean = false
): google.maps.Icon {
  // Quantize heading to nearest 5 degrees for cache hit maximization without visual difference
  const roundedHeading = Math.round(heading / 5) * 5;
  const cacheKey = `${roundedHeading}_${status}_${isSelected}`;
  if (markerIconCache.has(cacheKey)) {
    return markerIconCache.get(cacheKey)!;
  }

  let strokeColor = '#10b981'; // live
  let fillColor = '#0f172a';
  let arrowColor = '#10b981';

  if (status === 'OUTSIDE' || status === 'GPS ERROR') {
    strokeColor = '#ef4444';
    arrowColor = '#ef4444';
  } else if (status === 'RECENT' || status === 'STALE') {
    strokeColor = '#f59e0b';
    arrowColor = '#f59e0b';
  } else if (status === 'OFFLINE') {
    strokeColor = '#64748b';
    arrowColor = '#64748b';
  }

  const size = isSelected ? 44 : 36;
  const radius = size / 2;
  const ring = isSelected ? `<circle cx="${radius}" cy="${radius}" r="${radius - 2}" fill="none" stroke="#38bdf8" stroke-width="3" opacity="0.8"/>` : '';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      ${ring}
      <circle cx="${radius}" cy="${radius}" r="${radius - 5}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="3"/>
      <g transform="translate(${radius}, ${radius}) rotate(${roundedHeading}) translate(-12, -12)">
        <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" fill="${arrowColor}" stroke="#ffffff" stroke-width="0.8"/>
      </g>
    </svg>
  `;

  const icon = createSvgMarkerIcon({
    svg,
    width: size,
    height: size,
    anchorX: radius,
    anchorY: radius,
  });

  markerIconCache.set(cacheKey, icon);
  return icon;
}

// Start route badge pin
export function getStartBadgeIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="60" height="26" viewBox="0 0 60 26">
      <rect x="2" y="2" width="56" height="22" rx="11" fill="#10b981" stroke="#ffffff" stroke-width="2"/>
      <text x="30" y="16" fill="#ffffff" font-family="system-ui, sans-serif" font-size="10" font-weight="900" text-anchor="middle" letter-spacing="0.5">START</text>
    </svg>
  `;
  return createSvgMarkerIcon({ svg, width: 60, height: 26, anchorX: 30, anchorY: 13 });
}

// Current route badge pin
export function getCurrentBadgeIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="72" height="26" viewBox="0 0 72 26">
      <rect x="2" y="2" width="68" height="22" rx="11" fill="#2563eb" stroke="#ffffff" stroke-width="2"/>
      <text x="36" y="16" fill="#ffffff" font-family="system-ui, sans-serif" font-size="10" font-weight="900" text-anchor="middle" letter-spacing="0.5">CURRENT</text>
    </svg>
  `;
  return createSvgMarkerIcon({ svg, width: 72, height: 26, anchorX: 36, anchorY: 13 });
}

// Pinned geofence center marker
export function getPinCenterIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
      <circle cx="18" cy="18" r="15" fill="#0284c7" stroke="#ffffff" stroke-width="3"/>
      <circle cx="18" cy="18" r="5" fill="#ffffff"/>
    </svg>
  `;
  return createSvgMarkerIcon({ svg, width: 36, height: 36, anchorX: 18, anchorY: 18 });
}

// Search result pin
export function getSearchPinIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="130" height="26" viewBox="0 0 130 26">
      <defs>
        <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#6366f1"/>
          <stop offset="100%" stop-color="#2563eb"/>
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="126" height="22" rx="11" fill="url(#grad)" stroke="#ffffff" stroke-width="2"/>
      <text x="65" y="16" fill="#ffffff" font-family="system-ui, sans-serif" font-size="10" font-weight="900" text-anchor="middle" letter-spacing="0.5">📍 SEARCH RESULT</text>
    </svg>
  `;
  return createSvgMarkerIcon({ svg, width: 130, height: 26, anchorX: 65, anchorY: 13 });
}

// Current User Real Location Pulsing Blue Dot Icon (Google Maps official style)
export function getMyCurrentLocationIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
      <circle cx="18" cy="18" r="16" fill="#3b82f6" fill-opacity="0.3"/>
      <circle cx="18" cy="18" r="9" fill="#2563eb" stroke="#ffffff" stroke-width="2.5"/>
      <circle cx="18" cy="18" r="3.5" fill="#ffffff"/>
    </svg>
  `;
  return createSvgMarkerIcon({ svg, width: 36, height: 36, anchorX: 18, anchorY: 18 });
}

// Official Google Maps Mobile Red Drop Pin Marker
export function getGoogleRedPinIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="38" height="52" viewBox="0 0 38 52">
      <defs>
        <filter id="gpin-sh" x="-30%" y="-10%" width="160%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#000000" flood-opacity="0.4"/>
        </filter>
      </defs>
      <path d="M19 0C8.5 0 0 8.5 0 19c0 13.5 16.8 31.4 17.5 32.2a2 2 0 0 0 3 0C21.2 50.4 38 32.5 38 19 38 8.5 29.5 0 19 0z" fill="#ea4335" filter="url(#gpin-sh)"/>
      <circle cx="19" cy="19" r="8" fill="#7a1c14"/>
      <circle cx="19" cy="19" r="6" fill="#ffffff"/>
    </svg>
  `;
  return createSvgMarkerIcon({ svg, width: 38, height: 52, anchorX: 19, anchorY: 50 });
}

// Google Maps Official Blue Geofence Center Pin
export function getGoogleGeofenceCenterPinIcon(): google.maps.Icon {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="38" height="52" viewBox="0 0 38 52">
      <defs>
        <filter id="gblue-sh" x="-30%" y="-10%" width="160%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#000000" flood-opacity="0.35"/>
        </filter>
      </defs>
      <path d="M19 0C8.5 0 0 8.5 0 19c0 13.5 16.8 31.4 17.5 32.2a2 2 0 0 0 3 0C21.2 50.4 38 32.5 38 19 38 8.5 29.5 0 19 0z" fill="#1a73e8" filter="url(#gblue-sh)"/>
      <circle cx="19" cy="19" r="9" fill="#ffffff"/>
      <circle cx="19" cy="19" r="6" fill="#1a73e8"/>
    </svg>
  `;
  return createSvgMarkerIcon({ svg, width: 38, height: 52, anchorX: 19, anchorY: 50 });
}

// Standardized Google Maps Options that eliminate "box-by-box" tile loading and viewport seams
export function getStandardMapOptions(mode: string = 'roadmap'): google.maps.MapOptions {
  const normMode = mode.toLowerCase();
  const isDark = normMode === 'dark';
  const isSatellite = normMode === 'satellite' || normMode === 'hybrid';
  const isTerrain = normMode === 'terrain';

  return {
    disableDefaultUI: false,
    zoomControl: false, // Cleanly provided by GoogleMobileControls
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    gestureHandling: 'greedy',
    maxZoom: 20,
    minZoom: 4, // Prevents world repetition into multiple box-by-box grids on wide displays
    noClear: true, // Retains tiles from previous zoom level during zoom animation without clearing to empty boxes
    isFractionalZoomEnabled: true,
    backgroundColor: isDark ? '#090d16' : '#e5e3df',
    mapTypeId: isSatellite ? 'hybrid' : isTerrain ? 'terrain' : 'roadmap',
    styles: isDark ? DARK_MAP_STYLE : [],
    restriction: {
      latLngBounds: {
        north: 85,
        south: -85,
        west: -180,
        east: 180,
      },
      strictBounds: false,
    },
  };
}

