import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sih_inspection/core/config/app_config.dart';
import 'package:sih_inspection/core/storage/token_storage.dart';
import 'package:sih_inspection/services/api_service.dart';

class _InMemoryTokenStorage extends TokenStorage {
  String? _token;

  @override
  Future<void> saveToken(String token) async => _token = token;

  @override
  Future<String?> getToken() async => _token;

  @override
  Future<void> clearToken() async => _token = null;
}

void main() {
  group('Production API Contract & WSS Configuration Tests', () {
    test('AppConfig converts HTTPS API URL to WSS WebSocket URLs', () {
      AppConfig.setResolvedBaseUrl('https://example-backend.onrender.com');
      expect(AppConfig.apiBaseUrl, equals('https://example-backend.onrender.com/api'));
      expect(AppConfig.mediaBaseUrl, equals('https://example-backend.onrender.com'));
      expect(AppConfig.wsLiveUrl, equals('wss://example-backend.onrender.com/ws/live'));
      expect(
        AppConfig.wsLocationUrl('OFF-101'),
        equals('wss://example-backend.onrender.com/ws/location/OFF-101'),
      );
      expect(AppConfig.isProductionBackend, isTrue);
    });

    test('sendLocationUpdate sends accuracy field expected by LocationUpdatePayload', () async {
      AppConfig.setResolvedBaseUrl('https://example-backend.onrender.com');
      late Map<String, dynamic> capturedBody;
      final mockClient = MockClient((request) async {
        expect(request.url.toString(), equals('https://example-backend.onrender.com/api/location/update'));
        capturedBody = jsonDecode(request.body) as Map<String, dynamic>;
        return http.Response(jsonEncode({'is_inside': true}), 200);
      });

      final api = ApiService(client: mockClient, tokenStorage: _InMemoryTokenStorage());
      final ok = await api.sendLocationUpdate(
        userId: 'OFF-101',
        lat: 11.0168,
        lng: 76.9558,
        accuracy: 7.5,
      );

      expect(ok, isTrue);
      expect(capturedBody['accuracy'], equals(7.5));
      expect(capturedBody.containsKey('gps_accuracy'), isFalse);
    });

    test('createAssignment sends AssignmentCreateRequest schema keys', () async {
      AppConfig.setResolvedBaseUrl('https://example-backend.onrender.com');
      late Map<String, dynamic> capturedBody;
      final mockClient = MockClient((request) async {
        expect(request.url.toString(), equals('https://example-backend.onrender.com/api/assignments'));
        capturedBody = jsonDecode(request.body) as Map<String, dynamic>;
        return http.Response(jsonEncode({'success': true}), 200);
      });

      final api = ApiService(client: mockClient, tokenStorage: _InMemoryTokenStorage());
      final res = await api.createAssignment(
        assignedUserId: 'OFF-101',
        title: 'Audit Visit',
        assignedLocation: 'Coimbatore Center',
        targetLatitude: 11.0168,
        targetLongitude: 76.9558,
        allowedRadiusMeters: 150.0,
      );

      expect(res?['success'], isTrue);
      expect(capturedBody['user_id'], equals('OFF-101'));
      expect(capturedBody['target_location'], equals('Coimbatore Center'));
      expect(capturedBody['latitude'], equals(11.0168));
      expect(capturedBody['longitude'], equals(76.9558));
      expect(capturedBody['radius_meters'], equals(150.0));
    });

    test('submitInspectionEvidence sends JSON DirectEvidenceUploadRequest with base64 photo', () async {
      AppConfig.setResolvedBaseUrl('https://example-backend.onrender.com');
      late Map<String, dynamic> capturedBody;
      final mockClient = MockClient((request) async {
        expect(request.url.toString(), equals('https://example-backend.onrender.com/api/inspections/evidence'));
        expect(request.headers['content-type'], contains('application/json'));
        capturedBody = jsonDecode(request.body) as Map<String, dynamic>;
        return http.Response(jsonEncode({'success': true, 'evidence': {'id': 'evd-1'}}), 200);
      });

      final api = ApiService(client: mockClient, tokenStorage: _InMemoryTokenStorage());
      final res = await api.submitInspectionEvidence(
        inspectionId: 'insp-123',
        category: 'Infrastructure',
        latitude: 11.0168,
        longitude: 76.9558,
        gpsAccuracy: 6.0,
        fileBytes: [1, 2, 3, 4],
        filename: 'photo.jpg',
        evidenceType: 'PHOTO',
      );

      expect(res?['success'], isTrue);
      expect(capturedBody['evidence_type'], equals('PHOTO'));
      expect(capturedBody['image_base64'], startsWith('data:image/jpeg;base64,'));
      expect(capturedBody['accuracy'], equals(6.0));
    });

    test('sendHeartbeat posts DeviceRegisterRequest to /api/devices', () async {
      AppConfig.setResolvedBaseUrl('https://example-backend.onrender.com');
      late Uri capturedUri;
      final mockClient = MockClient((request) async {
        capturedUri = request.url;
        return http.Response(jsonEncode({'success': true}), 200);
      });

      final api = ApiService(client: mockClient, tokenStorage: _InMemoryTokenStorage());
      final ok = await api.sendHeartbeat('OFF-101', 'DEV-1');
      expect(ok, isTrue);
      expect(capturedUri.toString(), equals('https://example-backend.onrender.com/api/devices'));
    });

    test('login throws ApiException on 401/unreachable without mock fallback', () async {
      AppConfig.setResolvedBaseUrl('https://example-backend.onrender.com');
      final mockClient = MockClient((request) async {
        return http.Response('Unauthorized', 401);
      });
      final storage = _InMemoryTokenStorage();
      final api = ApiService(client: mockClient, tokenStorage: storage);

      expect(
        () => api.login('bad@example.com', 'wrongpass'),
        throwsA(isA<ApiException>()),
      );
      expect(await storage.getToken(), isNull);
    });
  });
}
