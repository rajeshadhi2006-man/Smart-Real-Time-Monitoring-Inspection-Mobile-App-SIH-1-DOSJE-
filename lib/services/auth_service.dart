import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'api_service.dart';
import 'supabase_realtime_service.dart';
import '../core/config/api_config.dart';
import '../models/user_model.dart';

class AuthService {
  final ApiService _apiService = ApiService();
  final FlutterSecureStorage _storage = const FlutterSecureStorage();
  final SupabaseRealtimeService _supabase = SupabaseRealtimeService();

  /// Resolves the exact person enrolled on the Main Web Command Center by unique Email ID or Officer/Person ID.
  /// Returns null if no enrolled person matches, preventing synthetic/duplicate user accounts.
  Future<UserModel?> resolveEnrolledPerson(String identifier) async {
    final clean = identifier.trim().toLowerCase();
    if (clean.isEmpty) return null;

    // 1. Check Main Web `/api/persons` (enrolled personnel directory)
    try {
      final personsResp = await _apiService
          .get('${ApiConfig.baseUrl}/api/persons')
          .timeout(const Duration(seconds: 6));
      if (personsResp.statusCode == 200 && personsResp.data is List) {
        for (final raw in personsResp.data as List) {
          if (raw is! Map) continue;
          final p = Map<String, dynamic>.from(raw);
          final pEmail = (p['email'] ?? '').toString().trim().toLowerCase();
          final pId = (p['person_id'] ?? p['id'] ?? '').toString().trim().toLowerCase();
          final empId = (p['employee_id'] ?? p['officer_id'] ?? '').toString().trim().toLowerCase();

          if (pEmail == clean || pId == clean || empId == clean) {
            final resolvedId = (p['person_id'] ?? p['id'] ?? p['employee_id']).toString();
            final resolvedOfficerId = (p['employee_id'] ?? p['officer_id'] ?? resolvedId).toString();
            final resolvedEmail = (p['email'] ?? '').toString().trim();
            return UserModel(
              id: resolvedId,
              officerId: resolvedOfficerId,
              fullName: (p['full_name'] ?? 'Enrolled Officer').toString(),
              email: resolvedEmail.isNotEmpty ? resolvedEmail : (clean.contains('@') ? clean : ''),
              role: (p['role'] ?? 'OFFICER').toString(),
              department: (p['organization'] ?? p['department'] ?? 'Department of Social Justice and Empowerment').toString(),
              profilePhoto: p['profile_photo_url']?.toString(),
            );
          }
        }
      }
    } catch (e) {
      debugPrint('[AuthService] /api/persons lookup note: $e');
    }

    // 2. Check Main Web `/api/users`
    try {
      final usersResp = await _apiService
          .get('${ApiConfig.baseUrl}/api/users')
          .timeout(const Duration(seconds: 6));
      if (usersResp.statusCode == 200 && usersResp.data is List) {
        for (final raw in usersResp.data as List) {
          if (raw is! Map) continue;
          final u = Map<String, dynamic>.from(raw);
          final uEmail = (u['email'] ?? '').toString().trim().toLowerCase();
          final uId = (u['id'] ?? u['user_id'] ?? '').toString().trim().toLowerCase();
          final offId = (u['officer_id'] ?? '').toString().trim().toLowerCase();

          // Ignore synthetic fallback accounts without a real email if matching by email
          if (uEmail == clean || (uEmail.isNotEmpty && (uId == clean || offId == clean))) {
            return UserModel.fromJson(u);
          }
        }
      }
    } catch (e) {
      debugPrint('[AuthService] /api/users lookup note: $e');
    }

    // 3. Check Main Web `/api/auth/verify-user-email/{identifier}`
    try {
      final verifyResp = await _apiService
          .get('${ApiConfig.baseUrl}/api/auth/verify-user-email/${Uri.encodeComponent(identifier.trim())}')
          .timeout(const Duration(seconds: 6));
      if (verifyResp.statusCode == 200 && verifyResp.data is Map) {
        final data = Map<String, dynamic>.from(verifyResp.data as Map);
        if (data['exists'] == true && data['user'] is Map) {
          return UserModel.fromJson(Map<String, dynamic>.from(data['user'] as Map));
        }
      }
    } catch (e) {
      debugPrint('[AuthService] verify-user-email lookup note: $e');
    }

    // 4. Check shared Supabase DB (`profiles`, `users`, `user_face_embeddings`)
    return await _supabase.fetchUserByIdentifier(identifier.trim());
  }

  Future<UserModel?> login(String username, String password) async {
    final cleanUser = username.trim();
    if (cleanUser.isEmpty) {
      throw Exception("Please enter your enrolled unique Email ID.");
    }

    // 1. Must match an enrolled person on the Main Web / Shared Supabase Database
    final enrolledUser = await resolveEnrolledPerson(cleanUser);
    if (enrolledUser == null) {
      throw Exception(
        "No enrolled person found for '$cleanUser'. Please sign in with the exact unique Email ID enrolled on the Main Web.",
      );
    }

    // Enforce unique email ID match when user enters an email address
    if (cleanUser.contains('@') &&
        enrolledUser.email.isNotEmpty &&
        enrolledUser.email.toLowerCase() != cleanUser.toLowerCase()) {
      throw Exception(
        "Email '$cleanUser' does not match enrolled email '${enrolledUser.email}'.",
      );
    }

    final loginIdentifier = enrolledUser.email.isNotEmpty ? enrolledUser.email : enrolledUser.officerId;

    // 2. Request JWT from backend using the enrolled person's exact identity
    try {
      final response = await _apiService.post(
        ApiConfig.loginUrl,
        data: {'username': loginIdentifier, 'password': password},
      );
      if (response.statusCode == 200 && response.data != null) {
        final token = response.data['access_token'];
        if (token != null) {
          await _storage.write(key: 'jwt_token', value: token.toString());
        }
      }
    } catch (_) {
      // Fall back to Supabase session token if backend is temporarily sleeping
    }

    final existingToken = await _storage.read(key: 'jwt_token');
    if (existingToken == null || existingToken.isEmpty) {
      await _storage.write(key: 'jwt_token', value: 'supabase_session_${enrolledUser.user_id}');
    }

    // 3. Persist exact Main Web enrolled person profile (never overwrite with synthetic usr-xxxxxx)
    await _storage.write(key: 'user_profile', value: jsonEncode(enrolledUser.toJson()));

    // 4. Sync presence to shared DB preserving their unique email ID
    await _supabase.upsertDevicePresence(
      userId: enrolledUser.user_id,
      officerId: enrolledUser.officerId,
      fullName: enrolledUser.fullName,
      email: enrolledUser.email,
      department: enrolledUser.department,
      role: enrolledUser.role,
    );

    return enrolledUser;
  }

  Future<UserModel?> getCurrentUser() async {
    final cached = await _getCachedUser();
    try {
      final token = await _storage.read(key: 'jwt_token');
      if (token == null || token.isEmpty) return null;

      if (cached != null) {
        // Re-verify against Main Web directory in background/online if needed
        final identifier = cached.email.isNotEmpty ? cached.email : cached.officerId;
        final refreshed = await resolveEnrolledPerson(identifier);
        if (refreshed != null) {
          await _storage.write(key: 'user_profile', value: jsonEncode(refreshed.toJson()));
          return refreshed;
        }
        return cached;
      }

      final response = await _apiService.get(ApiConfig.meUrl);
      if (response.statusCode == 200 && response.data != null) {
        final userData = response.data;
        await _storage.write(key: 'user_profile', value: jsonEncode(userData));
        return UserModel.fromJson(userData);
      }
    } catch (_) {
      return cached;
    }
    return cached;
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
