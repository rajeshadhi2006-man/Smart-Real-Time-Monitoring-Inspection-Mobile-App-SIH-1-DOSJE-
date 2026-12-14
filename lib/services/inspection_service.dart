import 'api_service.dart';
import 'supabase_realtime_service.dart';
import '../core/config/api_config.dart';
import '../models/alert_model.dart';
import '../models/assignment_model.dart';
import '../models/inspection_model.dart';

class InspectionService {
  final ApiService _apiService = ApiService();
  final SupabaseRealtimeService _supabase = SupabaseRealtimeService();
  static List<AssignmentModel> _cachedAssignments = [];
  static List<InspectionModel> _cachedInspections = [];

  Future<List<AssignmentModel>> getMyAssignments({String? userId}) async {
    final List<AssignmentModel> combined = [];

    try {
      final url = (userId != null && userId.isNotEmpty)
          ? ApiConfig.userAssignmentsUrl(userId)
          : ApiConfig.assignmentsUrl;
      final response = await _apiService.get(url).timeout(const Duration(seconds: 6));
      if (response.statusCode == 200 && response.data is List) {
        combined.addAll((response.data as List).map((x) => AssignmentModel.fromJson(x)));
      }
    } catch (_) {}

    // Always merge/read from the shared Supabase DB so assignments & inspections
    // created on the Command Center render immediately in real time
    try {
      final sbAssignments = await _supabase.fetchAssignments(userId: userId);
      for (final item in sbAssignments) {
        if (!combined.any((e) => e.id == item.id)) {
          combined.add(item);
        }
      }
    } catch (_) {}

    if (combined.isNotEmpty) {
      _cachedAssignments = combined;
      return combined;
    }

    return _cachedAssignments;
  }

  Future<List<InspectionModel>> getMyInspections() async {
    final List<InspectionModel> combined = [];

    try {
      final response = await _apiService.get(ApiConfig.inspectionsUrl).timeout(const Duration(seconds: 6));
      if (response.statusCode == 200) {
        if (response.data is List) {
          combined.addAll((response.data as List).map((x) => InspectionModel.fromJson(x)));
        } else if (response.data is Map<String, dynamic>) {
          combined.add(InspectionModel.fromJson(response.data as Map<String, dynamic>));
        }
      }
    } catch (_) {}

    try {
      final sbInspections = await _supabase.fetchInspections();
      for (final item in sbInspections) {
        if (!combined.any((e) => e.id == item.id)) {
          combined.add(item);
        }
      }
    } catch (_) {}

    if (combined.isNotEmpty) {
      _cachedInspections = combined;
      return combined;
    }

    return _cachedInspections;
  }

  Future<List<AlertModel>> getAlerts({String? userId}) async {
    final List<AlertModel> combined = [];

    try {
      final response = await _apiService.get(ApiConfig.alertsUrl).timeout(const Duration(seconds: 6));
      if (response.statusCode == 200 && response.data is List) {
        combined.addAll((response.data as List).map((x) => AlertModel.fromJson(x)));
      }
    } catch (_) {}

    try {
      final sbAlerts = await _supabase.fetchAlerts(userId: userId);
      for (final a in sbAlerts) {
        if (!combined.any((e) => e.id == a.id)) {
          combined.add(a);
        }
      }
    } catch (_) {}

    return combined;
  }

  Future<bool> submitInspectionReport({
    required String inspectionId,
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
    bool apiOk = false;
    try {
      final response = await _apiService.post(
        "${ApiConfig.inspectionsUrl}/$inspectionId/report",
        data: {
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
        },
      );
      apiOk = response.statusCode == 200;
    } catch (_) {}

    // Always sync directly to shared Supabase DB for Web Command Center & Inspector App
    final sbOk = await _supabase.submitInspectionReportToSharedDb(
      inspectionId: inspectionId,
      projectId: 'proj-001',
      inspectorId: inspectorId,
      inspectorName: inspectorName,
      latitude: latitude,
      longitude: longitude,
      accuracy: accuracy,
      geofenceStatus: geofenceStatus,
      observations: observations,
      complianceFindings: complianceFindings,
      violations: violations,
      beneficiarySummary: beneficiarySummary,
      staffSummary: staffSummary,
      remarks: remarks,
    );

    return apiOk || sbOk;
  }
}
