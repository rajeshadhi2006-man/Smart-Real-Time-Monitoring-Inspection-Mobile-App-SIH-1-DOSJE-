import os
from typing import Optional, Dict, Any
from pydantic import BaseModel, EmailStr
from fastapi import APIRouter, HTTPException, BackgroundTasks
from ..config import (
    SMTP_HOST,
    SMTP_PORT,
    SMTP_USER,
    SMTP_PASSWORD,
    SMTP_FROM_EMAIL,
    SMTP_FROM_NAME,
    SMTP_TO_EMAIL,
    SMTP_USE_TLS,
    SMTP_ENABLED,
    SMTP_COOLDOWN_SECONDS,
)
from ..services.email_service import (
    send_test_email,
    trigger_geofence_breach_email,
    _last_breach_email_times,
)
from ..database import query_one, query_all, execute_commit
from ..websocket.connection_manager import manager
from datetime import datetime
import uuid

router = APIRouter(prefix="/api/smtp", tags=["SMTP Real-Time Geofence Alert Service"])

class SMTPTestRequest(BaseModel):
    to_email: Optional[str] = None

class SMTPConfigUpdate(BaseModel):
    smtp_password: Optional[str] = None
    smtp_to_email: Optional[str] = None
    smtp_from_email: Optional[str] = None
    smtp_enabled: Optional[bool] = None

class GeofenceBreachSimulationRequest(BaseModel):
    user_id: Optional[str] = "USR-LIVE-01"
    distance_outside_meters: Optional[float] = 85.5

@router.get("/status")
def get_smtp_status():
    """Returns current SMTP configuration status and delivery readiness."""
    import backend.app.config as cfg
    has_pwd = bool(cfg.SMTP_PASSWORD and len(cfg.SMTP_PASSWORD.strip()) > 0)
    return {
        "smtp_host": cfg.SMTP_HOST,
        "smtp_port": cfg.SMTP_PORT,
        "smtp_user": cfg.SMTP_USER,
        "smtp_from_email": cfg.SMTP_FROM_EMAIL,
        "smtp_from_name": cfg.SMTP_FROM_NAME,
        "smtp_to_email": cfg.SMTP_TO_EMAIL,
        "smtp_use_tls": cfg.SMTP_USE_TLS,
        "smtp_enabled": cfg.SMTP_ENABLED,
        "smtp_cooldown_seconds": cfg.SMTP_COOLDOWN_SECONDS,
        "has_password": has_pwd,
        "status": "READY" if has_pwd else "PASSWORD_REQUIRED",
        "instructions": (
            "Gmail requires an App Password (16 characters). Generate one at: "
            "Google Account -> Security -> 2-Step Verification -> App Passwords, "
            "then update SMTP_PASSWORD in .env or via POST /api/smtp/config"
        ) if not has_pwd else "SMTP service active and ready for real-time dispatch."
    }

@router.post("/test")
async def send_smtp_test(req: Optional[SMTPTestRequest] = None):
    """Sends a live test verification email."""
    target = req.to_email if req and req.to_email else None
    result = await send_test_email(to_email=target)
    return result

@router.post("/config")
def update_smtp_config(payload: SMTPConfigUpdate):
    """Updates runtime SMTP configuration and persists to .env file."""
    import backend.app.config as cfg

    env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(__file__)))), ".env")
    if not os.path.exists(env_path):
        env_path = os.path.join(os.getcwd(), ".env")

    updates = {}
    if payload.smtp_password is not None:
        cfg.SMTP_PASSWORD = payload.smtp_password.strip()
        updates["SMTP_PASSWORD"] = cfg.SMTP_PASSWORD
    if payload.smtp_to_email is not None:
        cfg.SMTP_TO_EMAIL = payload.smtp_to_email.strip()
        updates["SMTP_TO_EMAIL"] = cfg.SMTP_TO_EMAIL
    if payload.smtp_from_email is not None:
        cfg.SMTP_FROM_EMAIL = payload.smtp_from_email.strip()
        updates["SMTP_FROM_EMAIL"] = cfg.SMTP_FROM_EMAIL
    if payload.smtp_enabled is not None:
        cfg.SMTP_ENABLED = payload.smtp_enabled
        updates["SMTP_ENABLED"] = "true" if cfg.SMTP_ENABLED else "false"

    # Persist to .env file if available
    try:
        if os.path.exists(env_path) and updates:
            with open(env_path, "r", encoding="utf-8") as f:
                lines = f.readlines()
            new_lines = []
            found_keys = set()
            for line in lines:
                matched = False
                for k, v in updates.items():
                    if line.startswith(f"{k}="):
                        new_lines.append(f"{k}={v}\n")
                        found_keys.add(k)
                        matched = True
                        break
                if not matched:
                    new_lines.append(line)
            for k, v in updates.items():
                if k not in found_keys:
                    new_lines.append(f"{k}={v}\n")
            with open(env_path, "w", encoding="utf-8") as f:
                f.writelines(new_lines)
    except Exception as e:
        print(f"[SMTP CONFIG SAVE WARNING] Could not persist to .env: {e}")

    return {
        "success": True,
        "message": "SMTP configuration updated successfully.",
        "status": get_smtp_status()
    }

@router.post("/simulate-breach")
async def simulate_geofence_breach(req: Optional[GeofenceBreachSimulationRequest] = None):
    """
    Simulates a live geofence breach event:
    1. Creates CRITICAL incident alert in the database
    2. Broadcasts ALERT_NEW event to connected WebSocket UI clients
    3. Triggers real-time SMTP dispatch to rajesh.s.iot..2025@snsct.org
    """
    user_id = req.user_id if req and req.user_id else "GOV-8147"
    dist_outside = req.distance_outside_meters if req and req.distance_outside_meters else 75.0

    # Look up user or default
    person = query_one("SELECT full_name, role, organization FROM persons WHERE person_id = ? OR employee_id = ?", (user_id, user_id))
    user_row = query_one("SELECT full_name, department FROM users WHERE user_id = ? OR id = ?", (user_id, user_id))
    
    name = (person["full_name"] if person else None) or (user_row["full_name"] if user_row else "Rajesh S (Field Inspector)")
    dept = (person["organization"] if person else None) or (user_row["department"] if user_row else "National Surveillance Unit")

    # Geofence details
    geo = query_one("SELECT * FROM geofences WHERE is_active = 1 LIMIT 1")
    geo_name = geo["name"] if geo else "National Headquarters Perimeter"
    lat = float(geo.get("center_latitude") or geo.get("latitude") or 11.016844) + 0.0035
    lng = float(geo.get("center_longitude") or geo.get("longitude") or 76.955832) + 0.0035

    now_str = datetime.utcnow().isoformat() + "Z"
    alert_id = f"alt-{uuid.uuid4().hex[:8]}"
    alert_title = f"🚨 LIVE PERIMETER BREACH: {name}"
    alert_desc = f"Personnel {name} ({user_id}) moved {dist_outside:.1f}m OUTSIDE designated geofence '{geo_name}'."

    # Persist alert in database
    execute_commit(
        """INSERT INTO alerts (id, user_id, user_name, officer_id, severity, alert_type, title, description, status, created_at)
           VALUES (?, ?, ?, ?, 'CRITICAL', 'GEOFENCE_BREACH', ?, ?, 'ACTIVE', ?)""",
        (alert_id, user_id, name, user_id, alert_title, alert_desc, now_str)
    )

    alert_obj = {
        "id": alert_id,
        "user_id": user_id,
        "user_name": name,
        "officer_id": user_id,
        "severity": "CRITICAL",
        "alert_type": "GEOFENCE_BREACH",
        "title": alert_title,
        "description": alert_desc,
        "status": "ACTIVE",
        "created_at": now_str,
        "latitude": lat,
        "longitude": lng,
        "distance_meters": dist_outside,
    }

    # Broadcast over WebSocket in real time
    await manager.broadcast({
        "type": "ALERT_NEW",
        "event": "ALERT_NEW",
        "data": alert_obj
    })

    # Trigger Real-Time Email
    email_res = await trigger_geofence_breach_email(
        person_name=name,
        person_id=user_id,
        department=dept,
        geofence_name=geo_name,
        distance_meters=dist_outside,
        latitude=lat,
        longitude=lng,
        timestamp_str=now_str,
        force=True, # Always force simulated breach emails
    )

    return {
        "success": True,
        "message": f"Geofence breach simulated for {name} ({user_id})",
        "alert": alert_obj,
        "email_dispatch": email_res
    }
