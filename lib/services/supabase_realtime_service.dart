import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../core/config/app_config.dart';
import '../models/alert_model.dart';
import '../models/assignment_model.dart';
import '../models/inspection_model.dart';
import '../models/user_model.dart';

/// Direct 24/7 Cloud & Real-Time Bridge to the Shared Supabase Database.
/// Connects the User App directly to the same PostgreSQL & Realtime cluster
/// used by the MoSJE Web Command Center (ctmkpwwbdexwkakuqpat.supabase.co),
/// removing any dependency on USB cables or local PC tunnels.
class SupabaseRealtimeService {
  static final SupabaseRealtimeService _instance = SupabaseRealtimeService._internal();
  factory SupabaseRealtimeService() => _instance;
  SupabaseRealtimeService._internal();

  static bool _initialized = false;
  RealtimeChannel? _realtimeChannel;
  final ValueNotifier<bool> isRealtimeConnected = ValueNotifier<bool>(false);

  static Future<void> ensureInitialized() async {
    if (_initialized) return;
    try {
      await Supabase.initialize(
        url: AppConfig.supabaseUrl,
        publishableKey: AppConfig.supabaseAnonKey,
      );
      _initialized = true;
      debugPrint('[Supabase] Initialized shared cloud DB: ${AppConfig.supabaseUrl}');
    } catch (e) {
      // May already be initialized on hot restart
      _initialized = true;
      debugPrint('[Supabase] Init notice: $e');
    }
  }

  SupabaseClient? get client {
    if (!_initialized) return null;
    try {
      return Supabase.instance.client;
    } catch (_) {
      return null;
    }
  }

  /// Subscribes to live Postgres changes across shared Command Center tables.
  void subscribeToRealtimeUpdates({
    VoidCallback? onInspectionsChanged,
    VoidCallback? onAssignmentsChanged,
    VoidCallback? onAlertsChanged,
    void Function(Map<String, dynamic> session)? onVcSessionRequested,
  }) {
    final sb = client;
    if (sb == null) return;

    unsubscribe();

    final channel = sb.channel('mosje-user-realtime-${DateTime.now().millisecondsSinceEpoch}');

    channel
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'inspections',
          callback: (_) => onInspectionsChanged?.call(),
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'geofence_assignments',
          callback: (_) => onAssignmentsChanged?.call(),
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'geofences',
          callback: (_) => onAssignmentsChanged?.call(),
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'alerts',
          callback: (_) => onAlertsChanged?.call(),
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.all,
          schema: 'public',
          table: 'inspection_evidence',
          callback: (_) => onInspectionsChanged?.call(),
        )
        .onPostgresChanges(
          event: PostgresChangeEvent.insert,
          schema: 'public',
          table: 'vc_sessions',
          callback: (payload) {
            final record = payload.newRecord;
            if (record.isNotEmpty) {
              onVcSessionRequested?.call(Map<String, dynamic>.from(record));
            }
          },
        );

    channel.subscribe((status, [error]) {
      isRealtimeConnected.value = status == RealtimeSubscribeStatus.subscribed;
      debugPrint('[SupabaseRealtime] Channel status: $status ${error ?? ""}');
    });

    _realtimeChannel = channel;
  }

  void unsubscribe() {
    if (_realtimeChannel != null) {
      try {
        client?.removeChannel(_realtimeChannel!);
      } catch (_) {}
      _realtimeChannel = null;
      isRealtimeConnected.value = false;
    }
  }

  /// Looks up an enrolled person in the shared Supabase `profiles`, `users`, or `user_face_embeddings` table.
  Future<UserModel?> fetchUserByIdentifier(String identifier) async {
    final sb = client;
    if (sb == null) return null;
    final clean = identifier.trim();
    if (clean.isEmpty) return null;

    try {
      final profiles = await sb
          .from('profiles')
          .select()
          .or('email.ilike.$clean,officer_id.ilike.$clean')
          .limit(1);
      if (profiles.isNotEmpty) {
        return UserModel.fromJson(Map<String, dynamic>.from(profiles.first));
      }
    } catch (e) {
      debugPrint('[Supabase] profiles lookup note: $e');
    }

    try {
      final users = await sb
          .from('users')
          .select()
          .or('email.ilike.$clean,user_id.ilike.$clean')
          .limit(1);
      if (users.isNotEmpty) {
        final row = Map<String, dynamic>.from(users.first);
        final rowEmail = (row['email'] ?? '').toString().trim();
        if (rowEmail.isNotEmpty) {
          return UserModel.fromJson(row);
        }
      }
    } catch (e) {
      debugPrint('[Supabase] users lookup note: $e');
    }

    try {
      final embRows = await sb
          .from('user_face_embeddings')
          .select('user_id,officer_id,full_name')
          .or('user_id.ilike.$clean,officer_id.ilike.$clean')
          .limit(1);
      if (embRows.isNotEmpty) {
        final row = Map<String, dynamic>.from(embRows.first);
        final uid = (row['user_id'] ?? '').toString();
        return UserModel(
          id: uid,
          officerId: (row['officer_id'] ?? uid).toString(),
          fullName: (row['full_name'] ?? 'Enrolled Officer').toString(),
          email: uid.contains('@') ? uid : '',
          role: 'OFFICER',
          department: 'Field Surveillance Unit',
        );
      }
    } catch (e) {
      debugPrint('[Supabase] user_face_embeddings lookup note: $e');
    }

    return null;
  }

  /// Fetches real assignments & inspections directly from the shared Supabase DB.
  /// Combines `geofence_assignments` + `geofences` and `inspections` + `projects`.
  Future<List<AssignmentModel>> fetchAssignments({String? userId}) async {
    final sb = client;
    if (sb == null) return [];

    final List<AssignmentModel> results = [];

    // 1. Check `geofence_assignments` joined with `geofences`
    try {
      var query = sb.from('geofence_assignments').select('*, geofences(*)');
      final rows = await query.order('created_at', ascending: false).limit(50);
      for (final row in rows) {
        final map = Map<String, dynamic>.from(row);
        final geo = map['geofences'] is Map ? Map<String, dynamic>.from(map['geofences']) : <String, dynamic>{};
        final assignedTo = (map['user_id'] ?? map['officer_id'] ?? '').toString();
        if (userId != null &&
            userId.isNotEmpty &&
            assignedTo.isNotEmpty &&
            assignedTo.toLowerCase() != userId.toLowerCase()) {
          continue;
        }
        results.add(AssignmentModel.fromJson({
          'id': map['id'],
          'assignment_id': map['id'],
          'user_id': assignedTo,
          'title': map['assignment_name'] ?? geo['name'] ?? 'Perimeter Assignment',
          'geofence_id': map['geofence_id'] ?? geo['id'] ?? '',
          'geofence_name': geo['name'] ?? map['assignment_name'] ?? 'Assigned Perimeter',
          'center_latitude': geo['center_latitude'] ?? 11.0168,
          'center_longitude': geo['center_longitude'] ?? 76.9558,
          'radius_meters': geo['radius_meters'] ?? 200.0,
          'status': map['status'] ?? 'ACTIVE',
          'assigned_by': map['assigned_by'] ?? 'Command Officer',
          'created_at': map['created_at'],
        }));
      }
    } catch (e) {
      debugPrint('[Supabase] geofence_assignments fetch note: $e');
    }

    // 2. Also load `inspections` joined with `projects` coordinates from shared DB
    try {
      final projectsRaw = await sb.from('projects').select();
      final Map<String, Map<String, dynamic>> projectsById = {};
      for (final p in projectsRaw) {
        final pm = Map<String, dynamic>.from(p);
        if (pm['id'] != null) {
          projectsById[pm['id'].toString()] = pm;
        }
      }

      final inspRows = await sb
          .from('inspections')
          .select()
          .order('created_at', ascending: false)
          .limit(30);
      for (final r in inspRows) {
        final map = Map<String, dynamic>.from(r);
        final inspId = (map['id'] ?? '').toString();
        if (results.any((a) => a.id == inspId)) continue;

        final proj = projectsById[map['project_id']?.toString() ?? ''];
        final double lat = ((proj?['latitude'] as num?)?.toDouble() ?? 0.0);
        final double lng = ((proj?['longitude'] as num?)?.toDouble() ?? 0.0);

        results.add(AssignmentModel.fromJson({
          'id': inspId,
          'assignment_id': inspId,
          'user_id': map['inspector_id'] ?? userId ?? '',
          'user_name': map['inspector_name'] ?? 'Field Inspector',
          'title': '${map['project_name'] ?? "DoSJE Inspection"} (${map['inspection_code'] ?? ""})',
          'description': map['reason'] ?? 'On-site compliance verification',
          'assigned_location': proj?['location_address'] ?? map['ngo_institute'] ?? 'DoSJE Facility',
          'institution_name': map['ngo_institute'] ?? proj?['ngo_institute'] ?? 'DoSJE Center',
          'geofence_id': proj?['geofence_id'] ?? inspId,
          'geofence_name': map['project_name'] ?? 'Inspection Site',
          'latitude': lat != 0.0 ? lat : 11.0168,
          'longitude': lng != 0.0 ? lng : 76.9558,
          'radius_meters': 250.0,
          'status': map['status'] ?? 'PENDING',
          'priority': map['priority'] ?? 'MEDIUM',
          'assignment_type': map['inspection_type'] == 'SURPRISE' ? 'SURPRISE_INSPECTION' : 'NORMAL_INSPECTION',
          'is_surprise': map['inspection_type'] == 'SURPRISE',
          'created_at': map['created_at'],
        }));
      }
    } catch (e) {
      debugPrint('[Supabase] inspections/projects fetch note: $e');
    }

    return results;
  }

  /// Fetches inspections directly from the shared Supabase `inspections` table.
  Future<List<InspectionModel>> fetchInspections() async {
    final sb = client;
    if (sb == null) return [];
    try {
      final rows = await sb
          .from('inspections')
          .select()
          .order('created_at', ascending: false)
          .limit(30);
      return rows
          .map((e) => InspectionModel.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    } catch (e) {
      debugPrint('[Supabase] fetchInspections error: $e');
    }
    return [];
  }

  /// Fetches active alerts directly from the shared Supabase `alerts` table.
  Future<List<AlertModel>> fetchAlerts({String? userId}) async {
    final sb = client;
    if (sb == null) return [];
    try {
      final rows = await sb
          .from('alerts')
          .select()
          .order('created_at', ascending: false)
          .limit(50);
      return rows
          .map((e) => AlertModel.fromJson(Map<String, dynamic>.from(e)))
          .toList();
    } catch (e) {
      debugPrint('[Supabase] fetchAlerts error: $e');
    }
    return [];
  }

  /// Publishes live GPS coordinates directly to the shared Supabase DB so the
  /// Command Center sees the officer even without USB or during backend cold starts.
  Future<void> publishLiveLocation({
    required String userId,
    required String officerId,
    String? fullName,
    required double latitude,
    required double longitude,
    required double accuracy,
    double speed = 0.0,
    double heading = 0.0,
    bool isInsideGeofence = false,
  }) async {
    final sb = client;
    if (sb == null) return;

    final nowIso = DateTime.now().toUtc().toIso8601String();
    try {
      await sb.from('locations').upsert({
        'user_id': userId,
        'latitude': latitude,
        'longitude': longitude,
        'accuracy': accuracy,
        'speed': speed,
        'heading': heading,
        'timestamp': nowIso,
        'status': 'online',
        'is_inside_geofence': isInsideGeofence ? 1 : 0,
        'updated_at': nowIso,
      }, onConflict: 'user_id');
    } catch (e) {
      debugPrint('[Supabase] locations upsert note: $e');
    }

    try {
      await sb.from('location_updates').insert({
        'user_id': userId,
        'officer_id': officerId,
        'full_name': fullName,
        'latitude': latitude,
        'longitude': longitude,
        'accuracy': accuracy,
        'speed': speed,
        'heading': heading,
        'is_inside_geofence': isInsideGeofence,
        'geofence_status': isInsideGeofence ? 'INSIDE' : 'OUTSIDE',
      });
    } catch (e) {
      debugPrint('[Supabase] location_updates insert note: $e');
    }
  }

  /// Marks this officer's device online in `devices` & `users` for Web Command Center & Inspector App.
  Future<void> upsertDevicePresence({
    required String userId,
    required String officerId,
    String? fullName,
    String? email,
    String? department,
    String? role,
  }) async {
    final sb = client;
    if (sb == null) return;
    final nowIso = DateTime.now().toUtc().toIso8601String();
    final deviceId = kIsWeb ? 'WEB-$officerId' : 'ANDROID-$officerId';

    try {
      await sb.from('devices').upsert({
        'device_id': deviceId,
        'user_id': userId,
        'device_type': kIsWeb ? 'FLUTTER_WEB_TERMINAL' : 'FLUTTER_USER_APP',
        'last_heartbeat': nowIso,
        'is_active': 1,
      }, onConflict: 'device_id');
    } catch (_) {}

    // Only upsert into `users` when a real unique email is known so we never create email-less duplicates
    final cleanEmail = (email ?? '').trim();
    if (cleanEmail.isNotEmpty) {
      try {
        await sb.from('users').upsert({
          'user_id': userId,
          'full_name': fullName ?? 'Field Officer',
          'email': cleanEmail,
          'department': department ?? 'Field Operations',
          'role': role ?? 'OFFICER',
          'status': 'online',
          'updated_at': nowIso,
        }, onConflict: 'user_id');
      } catch (_) {}
    }
  }

  /// Records a real geofence ENTRY/EXIT event directly in shared Supabase `geofence_events`.
  Future<void> recordGeofenceEvent({
    required String userId,
    required String officerId,
    required String geofenceId,
    required String geofenceName,
    required String eventType,
    required double latitude,
    required double longitude,
    required double accuracy,
  }) async {
    final sb = client;
    if (sb == null) return;
    try {
      await sb.from('geofence_events').insert({
        'user_id': userId,
        'officer_id': officerId,
        'geofence_id': geofenceId,
        'geofence_name': geofenceName,
        'event_type': eventType,
        'latitude': latitude,
        'longitude': longitude,
        'accuracy': accuracy,
        'timestamp': DateTime.now().toUtc().toIso8601String(),
      });
    } catch (e) {
      debugPrint('[Supabase] geofence_events insert note: $e');
    }
  }

  /// Records verified attendance & biometric check-in directly to shared Supabase DB.
  Future<void> recordAttendanceEntry({
    required String userId,
    required String officerId,
    String? fullName,
    required double latitude,
    required double longitude,
    required bool geofenceVerified,
    required bool faceVerified,
    required bool voiceVerified,
    String? geofenceId,
  }) async {
    final sb = client;
    if (sb == null) return;
    final nowIso = DateTime.now().toUtc().toIso8601String();
    final dateStr = nowIso.substring(0, 10);

    try {
      await sb.from('attendance_records').insert({
        'user_id': userId,
        'officer_id': officerId,
        'full_name': fullName,
        'check_in_time': nowIso,
        'latitude': latitude,
        'longitude': longitude,
        'face_verified': faceVerified,
        'voice_verified': voiceVerified,
        'location_verified': geofenceVerified,
        'status': 'PRESENT',
        'remarks': 'Verified via MoSJE User App',
      });
    } catch (e) {
      debugPrint('[Supabase] attendance_records insert note: $e');
    }

    try {
      await sb.from('attendance').insert({
        'user_id': userId,
        'officer_id': officerId,
        'date': dateStr,
        'check_in_time': nowIso,
        'entry_lat': latitude,
        'entry_lng': longitude,
        'status': 'PRESENT',
        'geofence_verified': geofenceVerified ? 1 : 0,
        'face_verified': faceVerified ? 1 : 0,
        'voice_verified': voiceVerified ? 1 : 0,
      });
    } catch (_) {}
  }

  /// Syncs submitted geo-tagged evidence directly to shared Supabase tables
  /// so both Web Command Center and Inspector App see it immediately.
  Future<String> submitEvidenceToSharedDb({
    required String assignmentId,
    required String userId,
    required Uint8List imageBytes,
    required double latitude,
    required double longitude,
    required double accuracy,
    required String geohash,
    required String capturedAt,
    String? description,
  }) async {
    final sb = client;
    final evId = 'evd-${DateTime.now().millisecondsSinceEpoch}';
    if (sb == null) return evId;

    final nowIso = DateTime.now().toUtc().toIso8601String();
    final dataUri = 'data:image/jpeg;base64,${base64Encode(imageBytes)}';

    try {
      await sb.from('inspection_evidence').insert({
        'id': evId,
        'inspection_id': assignmentId,
        'evidence_type': 'PHOTO',
        'file_url': dataUri,
        'latitude': latitude,
        'longitude': longitude,
        'timestamp': capturedAt,
        'inspector_id': userId,
        'description': description ?? 'Geo-tagged evidence ($geohash, ±${accuracy.toStringAsFixed(1)}m)',
      });
    } catch (e) {
      debugPrint('[Supabase] inspection_evidence insert note: $e');
    }

    try {
      await sb.from('inspections').update({
        'status': 'COMPLETED',
        'completion_time': nowIso,
        'updated_at': nowIso,
      }).eq('id', assignmentId);
    } catch (_) {}

    try {
      await sb.from('geofence_assignments').update({
        'status': 'COMPLETED',
      }).eq('id', assignmentId);
    } catch (_) {}

    return evId;
  }

  /// Submits an inspection report directly to shared Supabase `inspection_reports` & `inspections`.
  Future<bool> submitInspectionReportToSharedDb({
    required String inspectionId,
    required String projectId,
    required String inspectorId,
    required String inspectorName,
    required double latitude,
    required double longitude,
    required double accuracy,
    required String geofenceStatus,
    required String observations,
    required String complianceFindings,
    required String violations,
    required String beneficiarySummary,
    required String staffSummary,
    required String remarks,
  }) async {
    final sb = client;
    if (sb == null) return false;
    final nowIso = DateTime.now().toUtc().toIso8601String();
    var ok = false;

    try {
      await sb.from('inspection_reports').upsert({
        'inspection_id': inspectionId,
        'project_id': projectId.isNotEmpty ? projectId : 'proj-001',
        'inspector_id': inspectorId,
        'inspector_name': inspectorName,
        'latitude': latitude,
        'longitude': longitude,
        'accuracy': accuracy,
        'geofence_status': geofenceStatus,
        'observations': observations,
        'compliance_findings': complianceFindings,
        'violations': violations,
        'beneficiary_verification_summary': beneficiarySummary,
        'staff_verification_summary': staffSummary,
        'remarks': remarks,
        'final_status': 'COMPLETED',
      }, onConflict: 'inspection_id');
      ok = true;
    } catch (e) {
      debugPrint('[Supabase] inspection_reports upsert note: $e');
    }

    try {
      await sb.from('inspections').update({
        'status': 'COMPLETED',
        'inspector_id': inspectorId,
        'inspector_name': inspectorName,
        'completion_time': nowIso,
        'updated_at': nowIso,
      }).eq('id', inspectionId);
      ok = true;
    } catch (_) {}

    return ok;
  }

  /// Persists random verification / surprise VC outcome to shared Supabase DB.
  Future<void> completeRandomVerification({
    String? sessionId,
    required String userId,
    required bool verified,
    required double confidenceScore,
    required double latitude,
    required double longitude,
  }) async {
    final sb = client;
    if (sb == null) return;
    final nowIso = DateTime.now().toUtc().toIso8601String();

    if (sessionId != null && sessionId.isNotEmpty) {
      try {
        await sb.from('vc_sessions').update({
          'status': verified ? 'COMPLETED' : 'FAILED',
          'ended_at': nowIso,
          'audit_notes': 'User App verification ${verified ? "VERIFIED" : "FAILED"} at $latitude,$longitude',
        }).eq('id', sessionId);
      } catch (_) {}
    }

    try {
      await sb.from('verification_records').insert({
        'user_id': userId,
        'verification_type': 'MULTI_FACTOR_FUSION',
        'confidence_score': confidenceScore,
        'status': verified ? 'VERIFIED' : 'FAILED',
        'details': 'Surprise Random Verification (${latitude.toStringAsFixed(5)}, ${longitude.toStringAsFixed(5)})',
      });
    } catch (_) {}
  }

  /// Inserts an alert directly into shared Supabase `alerts` when an officer's face is enrolled,
  /// notifying the Inspector App to verify him.
  Future<void> notifyInspectorFaceEnrolled({
    required String userId,
    required String officerId,
    String? fullName,
    String? email,
  }) async {
    final sb = client;
    if (sb == null) return;
    final displayName = (fullName != null && fullName.trim().isNotEmpty) ? fullName.trim() : userId;
    final mailText = (email != null && email.trim().isNotEmpty) ? ' • $email' : '';

    try {
      await sb.from('alerts').insert({
        'user_id': userId,
        'user_name': displayName,
        'officer_id': officerId,
        'severity': 'HIGH',
        'alert_type': 'FACE_ENROLLED_VERIFY',
        'title': 'Face Enrolled — Verify Officer',
        'description': '$displayName ($officerId$mailText) has an enrolled face template and is ready for Inspector verification.',
        'status': 'ACTIVE',
      });
    } catch (e) {
      debugPrint('[Supabase] notifyInspectorFaceEnrolled alert note: $e');
    }
  }
}
