import 'package:flutter/foundation.dart';

enum EnvironmentTarget { emulator, physicalDevice, webLocal }

/// Application configuration handling environment values and feature flags.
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
    defaultValue: '',
  );

  static const String supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: '',
  );

  static bool get isSupabaseConfigured =>
      supabaseUrl.isNotEmpty && supabaseAnonKey.isNotEmpty;

  // Production Cloud Backend URL (override at build time with --dart-define=API_BASE_URL=https://...)
  static const String productionDefaultHost = 'https://sih-command-backend.onrender.com';

  // Target Development Hosts (not used in kReleaseMode)
  static const String androidEmulatorHost = 'http://10.0.2.2:8000';
  static const String physicalDeviceHost = String.fromEnvironment(
    'PHYSICAL_DEVICE_HOST',
    defaultValue: 'http://127.0.0.1:8000',
  );
  static const String webLocalhostHost = 'http://localhost:8000';

  static const String targetHostOverride = String.fromEnvironment(
    'TARGET_HOST',
    defaultValue: '',
  );

  static String? _resolvedBaseUrl;

  /// Sets or updates the active discovered backend base URL
  static void setResolvedBaseUrl(String url) {
    final trimmed = url.trim().replaceAll(RegExp(r'/+$'), '');
    if (trimmed.isEmpty) return;
    _resolvedBaseUrl = trimmed.endsWith('/api') ? trimmed : '$trimmed/api';
  }

  /// Dynamically computes the active FastAPI REST API base URL
  static String get apiBaseUrl {
    if (_resolvedBaseUrl != null && _resolvedBaseUrl!.isNotEmpty) {
      return _resolvedBaseUrl!;
    }

    const override = String.fromEnvironment('API_BASE_URL', defaultValue: '');
    if (override.isNotEmpty) {
      final clean = override.trim().replaceAll(RegExp(r'/+$'), '');
      return clean.endsWith('/api') ? clean : '$clean/api';
    }

    const backendUrl = String.fromEnvironment('BACKEND_URL', defaultValue: '');
    if (backendUrl.isNotEmpty) {
      final clean = backendUrl.trim().replaceAll(RegExp(r'/+$'), '');
      return clean.endsWith('/api') ? clean : '$clean/api';
    }

    if (kReleaseMode) {
      return '$productionDefaultHost/api';
    }

    if (targetHostOverride == 'production') return '$productionDefaultHost/api';
    if (targetHostOverride == 'emulator') return '$androidEmulatorHost/api';
    if (targetHostOverride == 'physical') return '$physicalDeviceHost/api';
    if (targetHostOverride == 'localhost' || targetHostOverride == 'web') return '$webLocalhostHost/api';

    if (kIsWeb) {
      return '$webLocalhostHost/api';
    } else if (defaultTargetPlatform == TargetPlatform.android) {
      // 127.0.0.1 directly routes over USB cable when adb reverse tcp:8000 tcp:8000 is active
      return 'http://127.0.0.1:8000/api';
    }
    return '$webLocalhostHost/api';
  }

  static bool get isProductionBackend => apiBaseUrl.startsWith('https://');

  /// Base host for serving static files, images, and evidence media
  static String get mediaBaseUrl {
    return apiBaseUrl.replaceAll(RegExp(r'/api$'), '');
  }

  /// Live WebSocket stream for real-time geofence, telemetry & alert events
  static String get wsLiveUrl {
    final base = mediaBaseUrl
        .replaceFirst('http://', 'ws://')
        .replaceFirst('https://', 'wss://');
    return '$base/ws/live';
  }

  /// Location WebSocket stream for user-specific real-time telemetry
  static String wsLocationUrl(String userId) {
    final base = mediaBaseUrl
        .replaceFirst('http://', 'ws://')
        .replaceFirst('https://', 'wss://');
    return '$base/ws/location/$userId';
  }

  static const bool useMockFallback = bool.fromEnvironment(
    'USE_MOCK_FALLBACK',
    defaultValue: false,
  );

  static bool get allowMockFallback => !kReleaseMode && useMockFallback;

  static const bool enableMockLocationDetection = bool.fromEnvironment(
    'ENABLE_MOCK_LOCATION_DETECTION',
    defaultValue: true,
  );

  /// Geofence radius tolerance around registered project coordinates (meters)
  static const double maxGeofenceRadiusMeters = 100.0;

  /// Minimum required GPS accuracy before allowing check-in (meters)
  static const double minGpsAccuracyMeters = 25.0;

  static const String _envTamperSalt = String.fromEnvironment(
    'TAMPER_EVIDENCE_SALT',
    defaultValue: '',
  );

  static String get tamperEvidenceSalt =>
      _envTamperSalt.isNotEmpty ? _envTamperSalt : (kReleaseMode ? '' : 'mosje_sih_dev_salt');
}
