import 'dart:async';
import 'package:geolocator/geolocator.dart';
import 'package:permission_handler/permission_handler.dart' as ph;

enum PermissionType {
  location,
  camera,
  microphone,
  notifications,
}

enum PermissionState {
  granted,
  denied,
  permanentlyDenied,
}

/// Service handling native device permissions for Government Officer audits.
class PermissionService {
  PermissionState _mapHandlerStatus(ph.PermissionStatus status) {
    if (status.isGranted || status.isLimited || status.isProvisional) {
      return PermissionState.granted;
    }
    if (status.isPermanentlyDenied || status.isRestricted) {
      return PermissionState.permanentlyDenied;
    }
    return PermissionState.denied;
  }

  PermissionState _mapGeolocatorStatus(LocationPermission perm) {
    if (perm == LocationPermission.always || perm == LocationPermission.whileInUse) {
      return PermissionState.granted;
    }
    if (perm == LocationPermission.deniedForever) {
      return PermissionState.permanentlyDenied;
    }
    return PermissionState.denied;
  }

  Future<Map<PermissionType, PermissionState>> checkAllPermissions() async {
    final locPerm = await Geolocator.checkPermission();
    final camStatus = await ph.Permission.camera.status;
    final micStatus = await ph.Permission.microphone.status;
    final notifStatus = await ph.Permission.notification.status;

    return {
      PermissionType.location: _mapGeolocatorStatus(locPerm),
      PermissionType.camera: _mapHandlerStatus(camStatus),
      PermissionType.microphone: _mapHandlerStatus(micStatus),
      PermissionType.notifications: _mapHandlerStatus(notifStatus),
    };
  }

  Future<PermissionState> requestPermission(PermissionType type) async {
    switch (type) {
      case PermissionType.location:
        final perm = await Geolocator.requestPermission();
        return _mapGeolocatorStatus(perm);
      case PermissionType.camera:
        return _mapHandlerStatus(await ph.Permission.camera.request());
      case PermissionType.microphone:
        return _mapHandlerStatus(await ph.Permission.microphone.request());
      case PermissionType.notifications:
        return _mapHandlerStatus(await ph.Permission.notification.request());
    }
  }

  Future<PermissionState> checkBackgroundLocationPermission() async {
    return _mapHandlerStatus(await ph.Permission.locationAlways.status);
  }

  Future<PermissionState> requestBackgroundLocationPermission() async {
    final whileInUse = await requestPermission(PermissionType.location);
    if (whileInUse != PermissionState.granted) {
      return whileInUse;
    }
    return _mapHandlerStatus(await ph.Permission.locationAlways.request());
  }

  Future<bool> openSystemSettings() async {
    return ph.openAppSettings();
  }
}
