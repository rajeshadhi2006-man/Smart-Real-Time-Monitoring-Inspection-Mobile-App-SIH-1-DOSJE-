import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'api_service.dart';
import 'supabase_realtime_service.dart';
import '../core/config/api_config.dart';
import '../models/user_model.dart';

class AuthService {
  final ApiService _apiService = ApiService();
  final FlutterSecureStorage _storage = const FlutterSecureStorage();
  final SupabaseRealtimeService _supabase = SupabaseRealtimeService();

  Future<UserModel?> login(String username, String password) async {
    final cleanUser = username.trim();

    try {
      final response = await _apiService.post(
        ApiConfig.loginUrl,
        data: {'username': cleanUser, 'password': password},
      );

      if (response.statusCode == 200 && response.data != null) {
        final data = response.data;
        final token = data['access_token'];
        var userData = data['user'];

        if (token != null) {
          await _storage.write(key: 'jwt_token', value: token);
        }
        // Enrich with real shared Supabase profile if available
        final sbProfile = await _supabase.fetchUserByIdentifier(cleanUser);
        if (sbProfile != null) {
          await _storage.write(key: 'user_profile', value: jsonEncode(sbProfile.toJson()));
          return sbProfile;
        }
        if (userData != null) {
          await _storage.write(key: 'user_profile', value: jsonEncode(userData));
          return UserModel.fromJson(userData);
        }
      }
    } catch (e) {
      // Fallback directly to Shared Supabase Database if Render backend is waking up
      final sbProfile = await _supabase.fetchUserByIdentifier(cleanUser);
      if (sbProfile != null) {
        await _storage.write(key: 'jwt_token', value: 'supabase_session_${sbProfile.user_id}');
        await _storage.write(key: 'user_profile', value: jsonEncode(sbProfile.toJson()));
        return sbProfile;
      }
      rethrow;
    }
    return null;
  }

  Future<UserModel?> getCurrentUser() async {
    try {
      final token = await _storage.read(key: 'jwt_token');
      if (token == null || token.isEmpty) return null;

      if (token.startsWith('supabase_session_')) {
        final cached = await _getCachedUser();
        if (cached != null) return cached;
      }

      final response = await _apiService.get(ApiConfig.meUrl);
      if (response.statusCode == 200 && response.data != null) {
        final userData = response.data;
        await _storage.write(key: 'user_profile', value: jsonEncode(userData));
        return UserModel.fromJson(userData);
      }
    } catch (_) {
      // Return cached user if network temporarily unavailable
      return await _getCachedUser();
    }
    return await _getCachedUser();
  }

  Future<UserModel?> _getCachedUser() async {
    try {
      final userJson = await _storage.read(key: 'user_profile');
      if (userJson != null) {
        return UserModel.fromJson(jsonDecode(userJson));
      }
    } catch (_) {}
    return null;
  }

  Future<UserModel?> getSavedUser() async {
    final token = await _storage.read(key: 'jwt_token');
    if (token == null || token.isEmpty) return null;
    return await getCurrentUser();
  }

  Future<String?> getToken() async {
    return await _storage.read(key: 'jwt_token');
  }

  Future<void> logout() async {
    try {
      await _apiService.post(ApiConfig.logoutUrl);
    } catch (_) {}
    await _storage.delete(key: 'jwt_token');
    await _storage.delete(key: 'user_profile');
  }
}

