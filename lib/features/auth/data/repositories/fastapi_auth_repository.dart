import 'dart:async';
import '../../../../core/config/app_config.dart';
import '../../../../core/storage/token_storage.dart';
import '../../../../services/api_service.dart';
import '../../domain/models/user_profile.dart';
import '../../domain/repositories/auth_repository.dart';
import 'mock_auth_repository.dart';

class FastApiAuthRepository implements AuthRepository {
  final ApiService _apiService;
  final TokenStorage _tokenStorage;
  final MockAuthRepository _mockFallback;
  final _controller = StreamController<UserProfile?>.broadcast();

  FastApiAuthRepository({
    ApiService? apiService,
    TokenStorage? tokenStorage,
    MockAuthRepository? mockFallback,
  })  : _apiService = apiService ?? ApiService(),
        _tokenStorage = tokenStorage ?? TokenStorage(),
        _mockFallback = mockFallback ?? MockAuthRepository();

  @override
  Stream<UserProfile?> get authStateChanges => _controller.stream;

  @override
  Future<UserProfile?> getCurrentUser() async {
    final token = await _tokenStorage.getToken();
    if (token == null || token.isEmpty) return null;

    try {
      final officer = await _apiService.getOfficerProfile();
      if (officer != null) {
        final user = UserProfile(
          id: officer.id,
          officerId: officer.id,
          fullName: officer.name,
          email: officer.email,
          role: UserRole.fromString(officer.role),
          department: officer.department,
          assignedDistrict: 'National Central Operations',
        );
        _controller.add(user);
        return user;
      }
    } on ApiException catch (e) {
      if (e.statusCode == 401 || e.statusCode == 403) {
        await _tokenStorage.clearToken();
        return null;
      }
      if (AppConfig.allowMockFallback) {
        return _mockFallback.getCurrentUser();
      }
      return null;
    } catch (_) {
      if (AppConfig.allowMockFallback) {
        return _mockFallback.getCurrentUser();
      }
      return null;
    }
    if (AppConfig.allowMockFallback) {
      return _mockFallback.getCurrentUser();
    }
    return null;
  }

  @override
  Future<UserProfile> loginWithEmailPassword({
    required String email,
    required String password,
  }) async {
    try {
      final token = await _apiService.login(email, password);
      if (token != null) {
        final officer = await _apiService.getOfficerProfile();
        final user = UserProfile(
          id: officer?.id ?? email.split('@')[0],
          officerId: officer?.id ?? 'OFF-001',
          fullName: officer?.name ?? (email.contains('@') ? email.split('@')[0].toUpperCase() : 'Field Officer'),
          email: officer?.email ?? email,
          role: UserRole.fromString(officer?.role),
          department: officer?.department ?? 'Ministry of Social Justice and Empowerment',
          assignedDistrict: 'National Central Operations',
        );

        _controller.add(user);
        return user;
      }
    } catch (e) {
      if (AppConfig.allowMockFallback) {
        final fallbackUser = await _mockFallback.loginWithEmailPassword(
          email: email,
          password: password,
        );
        _controller.add(fallbackUser);
        return fallbackUser;
      }
      rethrow;
    }

    if (AppConfig.allowMockFallback) {
      final fallbackUser = await _mockFallback.loginWithEmailPassword(
        email: email,
        password: password,
      );
      _controller.add(fallbackUser);
      return fallbackUser;
    }
    throw ApiException(401, 'Authentication failed. Please check credentials and network connection.');
  }

  @override
  Future<void> sendPasswordResetEmail(String email) async {
    // Password reset endpoint integration
  }

  @override
  Future<void> logout() async {
    await _tokenStorage.clearToken();
    _controller.add(null);
  }
}
