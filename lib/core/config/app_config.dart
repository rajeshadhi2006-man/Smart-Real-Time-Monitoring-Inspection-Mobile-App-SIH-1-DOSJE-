import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

/// Central application configuration handling API endpoints, environments, and feature flags.
/// Supports zero-code switching between Development, Staging, and Production via:
/// `--dart-define=API_BASE_URL=https://sih-user-backend.onrender.com/api`
class AppConfig {
  const AppConfig._();

  static const String appName = 'MoSJE Nirikshan';
  static const String appFullTitle =
      'Smart Real-Time Monitoring & Inspection System';
  static const String departmentName =
      'Ministry of Social Justice and Empowerment';
  static const String portalUrl = 'https://socialjustice.gov.in';

  // Environment defines (configurable via --dart-define)
  static const String supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://ctmkpwwbdexwkakuqpat.supabase.co',
  );

  static const String supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue:
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN0bWtwd3diZGV4d2tha3VxcGF0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg2MDk4MDAsImV4cCI6MjEwNDE4NTgwMH0.ilxOvgsxXQoD3Rh6pZgmfiEMET5u3RtS-B0W_kOEhLU',
  );

  static const bool enableMockLocationDetection = bool.fromEnvironment(
    'ENABLE_MOCK_LOCATION_DETECTION',
    defaultValue: true,
  );

  // Runtime overrides for local device testing without rebuild
  static const FlutterSecureStorage _storage = FlutterSecureStorage();
  static const String _storageKey = 'custom_api_base_url';

  /// Current Active PC Wi-Fi IP (local dev fallback only)
  static const String localLanIp = '10.77.108.231';
  /// Phone Hotspot Subnet Fallback IP (local dev fallback only)
  static const String hotspotLanIp = '10.35.253.231';

  static String? _runtimeBaseUrl;

  static String _cleanUrl(String url) {
    String clean = url.trim();
    if (clean.endsWith('/')) {
      clean = clean.substring(0, clean.length - 1);
    }
    if (!clean.endsWith('/api')) {
      clean = '$clean/api';
    }
    return clean;
  }

  /// Dedicated 24/7 Render Cloud Backend for User App (deploy via render.yaml)
  static const String primaryCloudUrl = 'https://sih-user-backend.onrender.com/api';

  /// Existing Live 24/7 Shared Render Command Backend (already online on Render + Supabase)
  static const String sharedCloudUrl = 'https://sih-command-backend.onrender.com/api';

  /// Local dev fallbacks (never prioritized over 24/7 cloud)
  static const String localWifiUrl = 'http://10.77.108.231:8000/api';
  static const String usbLoopbackUrl = 'http://127.0.0.1:8000/api';

  static const String _envApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  /// Ordered list of candidate endpoints: 24/7 Cloud first (no USB required), local dev last
  static List<String> get candidateEndpoints => [
    if (_envApiBaseUrl.isNotEmpty) _cleanUrl(_envApiBaseUrl),
    if (_runtimeBaseUrl != null &&
        _runtimeBaseUrl!.isNotEmpty &&
        !_isLegacyLocalOrTunnel(_runtimeBaseUrl!))
      _runtimeBaseUrl!,
    primaryCloudUrl,                 // 1. Dedicated 24/7 Render User Backend
    sharedCloudUrl,                  // 2. Live 24/7 Shared Render Command Backend
    if (!kIsWeb) ...[
      localWifiUrl,                  // 3. Local Wi-Fi LAN (dev only)
      'http://10.35.253.231:8000/api', // 4. Mobile Hotspot Subnet (dev only)
      'http://192.168.43.1:8000/api',  // 5. Android Hotspot Gateway (dev only)
      'http://10.0.2.2:8000/api',      // 6. Android Emulator (dev only)
      usbLoopbackUrl,                // 7. USB Loopback (dev only)
    ],
  ];

  static bool _isLegacyLocalOrTunnel(String url) {
    return url.contains('trycloudflare.com') ||
        url.contains('loca.lt') ||
        url.contains('127.0.0.1') ||
        url.contains('localhost') ||
        url.contains('10.77.108.231') ||
        url.contains('10.35.253.231');
  }

  /// Initialize persistent runtime configuration on startup with cloud-first auto-discovery
  static Future<void> init() async {
    try {
      final savedUrl = await _storage.read(key: _storageKey);
      if (savedUrl != null && savedUrl.trim().isNotEmpty) {
        // Purge dead tunnels and stale USB/LAN overrides so phones connect 24/7 over internet
        if (_isLegacyLocalOrTunnel(savedUrl)) {
          await _storage.delete(key: _storageKey);
          _runtimeBaseUrl = null;
        } else {
          _runtimeBaseUrl = _cleanUrl(savedUrl.trim());
        }
      }
    } catch (_) {}

    // Auto-probe in background to bind to the healthiest 24/7 cloud endpoint
    autoDiscoverWorkingEndpoint().catchError((_) => null);
  }

  /// Automatically tests candidate endpoints and binds to the first healthy one
  static Future<String?> autoDiscoverWorkingEndpoint() async {
    final candidates = candidateEndpoints;
    for (final candidate in candidates) {
      final isWorking = await probeEndpoint(candidate);
      if (isWorking) {
        debugPrint("[AppConfig] Auto-discovered reachable backend: $candidate");
        await setRuntimeBaseUrl(candidate);
        return candidate;
      }
    }
    return null;
  }

  /// Cross-platform health probe (works on Web, Android, iOS, Desktop)
  static Future<bool> probeEndpoint(String baseUrl) async {
    try {
      final clean = _cleanUrl(baseUrl);
      final testUri = Uri.parse('$clean/health');
      final response = await http
          .get(testUri, headers: {'Accept': 'application/json'})
          .timeout(const Duration(seconds: 6));
      if (response.statusCode == 200) {
        final body = response.body.toLowerCase();
        return body.contains('healthy') || body.contains('status') || body.contains('ok');
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  static Future<void> setRuntimeBaseUrl(String url) async {
    final clean = _cleanUrl(url);
    _runtimeBaseUrl = clean;
    try {
      await _storage.write(key: _storageKey, value: clean);
    } catch (_) {}
  }

  static Future<void> clearRuntimeBaseUrl() async {
    _runtimeBaseUrl = null;
    try {
      await _storage.delete(key: _storageKey);
    } catch (_) {}
  }

  /// Primary centralized API Base URL (24/7 Cloud by default on all platforms)
  static String get apiBaseUrl {
    if (_runtimeBaseUrl != null && _runtimeBaseUrl!.isNotEmpty) {
      return _runtimeBaseUrl!;
    }

    if (_envApiBaseUrl.isNotEmpty) {
      return _cleanUrl(_envApiBaseUrl);
    }

    return sharedCloudUrl;
  }

  /// Root server host URL without trailing /api
  static String get serverRootUrl {
    final base = apiBaseUrl;
    if (base.endsWith('/api')) {
      return base.substring(0, base.length - 4);
    }
    return base;
  }

  /// Base WebSocket server URL
  static String get wsUrl {
    final root = serverRootUrl;
    return root.replaceFirst('http://', 'ws://').replaceFirst('https://', 'wss://');
  }

  /// Live WebSocket stream for real-time geofence, telemetry & alert events
  static String get wsLiveUrl {
    return '$wsUrl/ws/live';
  }

  /// Location WebSocket stream for user-specific real-time telemetry
  static String wsLocationUrl(String userId) {
    return '$wsUrl/ws/location/$userId';
  }

  /// Geofence radius tolerance around registered project coordinates (meters)
  static const double maxGeofenceRadiusMeters = 100.0;

  /// Minimum required GPS accuracy before allowing check-in (meters)
  static const double minGpsAccuracyMeters = 25.0;

  static const String tamperEvidenceSalt = String.fromEnvironment(
    'TAMPER_EVIDENCE_SALT',
    defaultValue: 'mosje_sih_secure_salt_2026',
  );
}
