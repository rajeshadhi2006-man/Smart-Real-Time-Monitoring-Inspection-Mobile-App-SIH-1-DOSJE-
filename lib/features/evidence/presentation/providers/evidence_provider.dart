import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../core/security/evidence_hasher.dart';
import '../../../../providers/realtime_connection_provider.dart';
import '../../../../services/api_service.dart';
import '../../domain/models/evidence_item.dart';

class EvidenceNotifier extends StateNotifier<List<EvidenceItem>> {
  final ApiService _apiService;

  EvidenceNotifier(this._apiService) : super([]) {
    loadEvidence();
  }

  Future<void> loadEvidence({String? assignmentId}) async {
    try {
      final List<Map<String, dynamic>> rawList;
      if (assignmentId != null && assignmentId.isNotEmpty) {
        rawList = await _apiService.getInspectionEvidence(assignmentId);
      } else {
        rawList = await _apiService.getAllEvidence();
      }
      final items = rawList.map((j) => EvidenceItem.fromJson(j)).toList();
      state = items;
    } catch (_) {}
  }

  Future<EvidenceItem> captureAndUploadEvidence({
    required String inspectionId,
    required EvidenceType type,
    required String categoryTag,
    required List<int> fileBytes,
    required String localFilePath,
    required String filename,
    required double lat,
    required double lon,
    required double accuracy,
    String? userId,
  }) async {
    final capturedAt = DateTime.now();
    final sha256Hash = EvidenceHasher.generateEvidenceHash(
      fileBytes: fileBytes,
      inspectionId: inspectionId,
      latitude: lat,
      longitude: lon,
      capturedAt: capturedAt,
    );
    final tempId = 'EVD-${capturedAt.millisecondsSinceEpoch}';

    final uploadingItem = EvidenceItem(
      id: tempId,
      inspectionId: inspectionId,
      type: type,
      localFilePath: localFilePath,
      capturedAt: capturedAt,
      latitude: lat,
      longitude: lon,
      sha256Hash: sha256Hash,
      categoryTag: categoryTag,
      status: EvidenceUploadStatus.uploading,
      uploadProgress: 0.4,
    );
    state = [uploadingItem, ...state];

    final res = await _apiService.submitInspectionEvidence(
      inspectionId: inspectionId,
      category: categoryTag,
      latitude: lat,
      longitude: lon,
      gpsAccuracy: accuracy,
      fileBytes: fileBytes,
      filename: filename,
      evidenceType: type == EvidenceType.video ? 'VIDEO' : 'PHOTO',
      userId: userId,
    );

    if (res == null || res['success'] != true) {
      state = state
          .map((e) => e.id == tempId
              ? e.copyWith(status: EvidenceUploadStatus.failed, uploadProgress: 0.0)
              : e)
          .toList();
      throw Exception('Failed to upload evidence to backend.');
    }

    final serverEvd = res['evidence'] is Map<String, dynamic>
        ? res['evidence'] as Map<String, dynamic>
        : <String, dynamic>{};
    final uploadedItem = EvidenceItem(
      id: serverEvd['id']?.toString() ?? tempId,
      inspectionId: inspectionId,
      type: type,
      localFilePath: localFilePath,
      remoteUrl: serverEvd['file_url']?.toString(),
      capturedAt: capturedAt,
      latitude: lat,
      longitude: lon,
      sha256Hash: sha256Hash,
      categoryTag: categoryTag,
      status: EvidenceUploadStatus.uploaded,
      uploadProgress: 1.0,
    );

    state = state.map((e) => e.id == tempId ? uploadedItem : e).toList();
    return uploadedItem;
  }

  void addEvidenceItem(EvidenceItem item) {
    state = [item, ...state];
  }

  void removeEvidence(String id) {
    state = state.where((item) => item.id != id).toList();
  }
}

final evidenceStateProvider =
    StateNotifierProvider<EvidenceNotifier, List<EvidenceItem>>((ref) {
  final apiService = ref.watch(apiServiceProvider);
  final notifier = EvidenceNotifier(apiService);

  ref.listen<AsyncValue<Map<String, dynamic>>>(realtimeEventProvider, (previous, next) {
    next.whenData((data) {
      final String event = (data['event'] ?? data['type'] ?? '').toString().toUpperCase();
      if (event.contains('EVIDENCE') || event.contains('INSPECTION')) {
        notifier.loadEvidence();
      }
    });
  });

  return notifier;
});
