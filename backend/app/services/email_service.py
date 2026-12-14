"""
Real-Time SMTP Email Dispatch Engine for Automated Geofence Monitoring & Breach Detection.
Sends instantaneous high-priority alerts when a monitored officer/person leaves their assigned geofence perimeter.
Default Sender: rajeshadhi2006@gmail.com
Default Recipient: rajesh.s.iot..2025@snsct.org
"""
import os
import time
import smtplib
import asyncio
import logging
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr, formatdate
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any, List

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

logger = logging.getLogger("smtp_service")
logger.setLevel(logging.INFO)

# In-memory cooldown cache: { user_id: last_timestamp_sent }
_last_breach_email_times: Dict[str, float] = {}

# Indian Standard Time (IST) offset: UTC+5:30
IST = timezone(timedelta(hours=5, minutes=30))

def get_ist_time_str(dt: Optional[datetime] = None) -> str:
    """Formats datetime in Indian Standard Time (IST)."""
    if dt is None:
        dt = datetime.now(timezone.utc)
    elif dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    ist_time = dt.astimezone(IST)
    return ist_time.strftime("%d-%b-%Y %I:%M:%S %p IST")

def _send_smtp_sync(
    subject: str,
    html_content: str,
    text_content: str,
    to_emails: List[str],
    from_email: str = SMTP_FROM_EMAIL,
    from_name: str = SMTP_FROM_NAME,
) -> Dict[str, Any]:
    """
    Synchronous SMTP sending worker designed to run inside threadpool executor.
    Supports TLS (Port 587) and SSL (Port 465).
    """
    clean_recipients = []
    for em in to_emails:
        if not em:
            continue
        clean = em.strip()
        while ".." in clean:
            clean = clean.replace("..", ".")
        clean_recipients.append(clean)
    to_emails = clean_recipients

    import backend.app.config as cfg

    active_enabled = cfg.SMTP_ENABLED
    active_password = (cfg.SMTP_PASSWORD or "").strip().replace(" ", "")
    active_user = cfg.SMTP_USER
    active_host = cfg.SMTP_HOST
    active_port = cfg.SMTP_PORT
    active_use_tls = cfg.SMTP_USE_TLS

    if not active_enabled:
        logger.info("[SMTP] Email delivery disabled via SMTP_ENABLED=false")
        return {"success": False, "reason": "SMTP_ENABLED is false"}

    if not active_password:
        msg = (
            "[SMTP ALERT NOTIFICATION SIMULATED] "
            f"Subject: '{subject}' -> Target: {to_emails}. "
            "SMTP_PASSWORD is empty in .env. To deliver actual emails via Gmail, "
            "generate a 16-character App Password at: "
            "https://myaccount.google.com/apppasswords and set SMTP_PASSWORD in .env."
        )
        print(f"\n{'='*70}\n{msg}\n{'='*70}\n")
        return {
            "success": False,
            "simulated": True,
            "message": "SMTP_PASSWORD not configured in .env. Notification logged to console.",
            "to": to_emails,
        }

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = formataddr((from_name, from_email))
        msg["To"] = ", ".join(to_emails)
        msg["Date"] = formatdate(localtime=True)
        msg["X-Priority"] = "1"  # High priority
        msg["Importance"] = "High"

        # Attach text & HTML parts
        msg.attach(MIMEText(text_content, "plain", "utf-8"))
        msg.attach(MIMEText(html_content, "html", "utf-8"))

        if active_port == 465:
            server = smtplib.SMTP_SSL(active_host, active_port, timeout=15)
        else:
            server = smtplib.SMTP(active_host, active_port, timeout=15)
            if active_use_tls:
                server.starttls()

        server.login(active_user, active_password)
        server.sendmail(from_email, to_emails, msg.as_string())
        server.quit()

        print(f"[SMTP SUCCESS] Real-time Geofence Alert Email dispatched to {to_emails} via {active_host}")

        return {
            "success": True,
            "to": to_emails,
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "message": f"Alert successfully delivered to {', '.join(to_emails)}",
        }

    except smtplib.SMTPAuthenticationError as e:
        err_msg = (
            f"Gmail SMTP Authentication Failed: {e}. "
            "Note: Gmail requires a 16-character Google 'App Password' instead of your personal account password. "
            "Create one at Google Account -> Security -> 2-Step Verification -> App Passwords."
        )
        print(f"[SMTP AUTH ERROR] {err_msg}")
        return {"success": False, "error": err_msg}
    except Exception as e:
        err_msg = f"Failed to deliver email through {SMTP_HOST}:{SMTP_PORT}: {str(e)}"
        print(f"[SMTP ERROR] {err_msg}")
        return {"success": False, "error": err_msg}

async def send_email_in_background(
    subject: str,
    html_content: str,
    text_content: str,
    to_emails: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Non-blocking async dispatcher that offloads network I/O to a background thread
    so real-time GPS telemetry is never delayed.
    """
    recipients = to_emails or [addr.strip() for addr in SMTP_TO_EMAIL.split(",") if addr.strip()]
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(
        None,
        _send_smtp_sync,
        subject,
        html_content,
        text_content,
        recipients,
    )

def build_geofence_breach_html(
    person_name: str,
    person_id: str,
    department: str,
    geofence_name: str,
    distance_meters: float,
    latitude: float,
    longitude: float,
    timestamp_str: Optional[str] = None,
    dashboard_url: str = "http://localhost:5173",
) -> str:
    """Builds a responsive, high-contrast MoSJE security alert HTML email."""
    maps_url = f"https://www.google.com/maps?q={latitude},{longitude}"
    now_ist = get_ist_time_str()
    breach_distance_display = f"{distance_meters:,.1f} meters" if distance_meters > 0 else "Boundary Crossed"

    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Geofence Breach Security Alert</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0b1120; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #e2e8f0;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0b1120; padding: 24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width: 600px; width: 100%; background-color: #0f172a; border-radius: 12px; border: 1px solid #1e293b; overflow: hidden; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5);">
          
          <!-- Government Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #b91c1c 0%, #991b1b 100%); padding: 18px 24px; text-align: left; border-bottom: 2px solid #ef4444;">
              <table width="100%" border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; color: #fecaca;">
                      GOVERNMENT OF INDIA • DOSJE / NIRIKSHAN
                    </div>
                    <div style="font-size: 19px; font-weight: 800; color: #ffffff; margin-top: 4px; letter-spacing: 0.5px;">
                      🚨 CRITICAL GEOFENCE PERIMETER BREACH
                    </div>
                  </td>
                  <td align="right" style="vertical-align: middle;">
                    <span style="background-color: #450a0a; border: 1px solid #f87171; color: #ffffff; padding: 4px 10px; border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px;">
                      LIVE BREACH
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Alert Summary Notice -->
          <tr>
            <td style="padding: 24px 28px 16px 28px;">
              <div style="background-color: #1e1b4b; border-left: 4px solid #6366f1; padding: 14px 18px; border-radius: 6px; margin-bottom: 20px;">
                <div style="font-size: 13px; font-weight: 600; color: #c7d2fe; line-height: 1.4;">
                  REAL-TIME AUTOMATED DISPATCH: Monitored field personnel has moved <strong style="color: #ffffff;">OUTSIDE</strong> their designated geofence perimeter boundary.
                </div>
              </div>

              <!-- Personnel & Location Card -->
              <table width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #1e293b; border-radius: 8px; border: 1px solid #334155; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 16px 20px; border-bottom: 1px solid #334155;">
                    <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; font-weight: 700; letter-spacing: 0.5px;">Monitored Personnel</div>
                    <div style="font-size: 16px; font-weight: 700; color: #f8fafc; margin-top: 3px;">
                      {person_name} <span style="font-size: 12px; color: #38bdf8; font-weight: 500;">({person_id})</span>
                    </div>
                    <div style="font-size: 12px; color: #94a3b8; margin-top: 2px;">{department}</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 16px 20px; border-bottom: 1px solid #334155;">
                    <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; font-weight: 700; letter-spacing: 0.5px;">Assigned Geofence Boundary</div>
                    <div style="font-size: 15px; font-weight: 600; color: #f8fafc; margin-top: 3px;">
                      📍 {geofence_name}
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 16px 20px; border-bottom: 1px solid #334155;">
                    <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; font-weight: 700; letter-spacing: 0.5px;">Perimeter Departure Distance</div>
                    <div style="font-size: 18px; font-weight: 800; color: #f87171; margin-top: 3px;">
                      {breach_distance_display} outside allowed zone
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 16px 20px; border-bottom: 1px solid #334155;">
                    <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; font-weight: 700; letter-spacing: 0.5px;">GNSS Live Coordinates</div>
                    <div style="font-size: 14px; font-family: monospace; font-weight: 600; color: #38bdf8; margin-top: 3px;">
                      {latitude:.6f}, {longitude:.6f}
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 16px 20px;">
                    <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; font-weight: 700; letter-spacing: 0.5px;">Incident Timestamp</div>
                    <div style="font-size: 14px; font-weight: 600; color: #e2e8f0; margin-top: 3px;">
                      ⏱ {now_ist}
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Action Buttons -->
              <table width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top: 10px; margin-bottom: 24px;">
                <tr>
                  <td align="center" style="padding-right: 6px;">
                    <a href="{maps_url}" target="_blank" style="display: block; background-color: #2563eb; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 6px; font-weight: 700; font-size: 13px; text-align: center; box-shadow: 0 4px 6px -1px rgba(37, 99, 235, 0.4);">
                      🗺️ View on Google Maps
                    </a>
                  </td>
                  <td align="center" style="padding-left: 6px;">
                    <a href="{dashboard_url}/map" target="_blank" style="display: block; background-color: #0f766e; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 6px; font-weight: 700; font-size: 13px; text-align: center; box-shadow: 0 4px 6px -1px rgba(15, 118, 110, 0.4);">
                      🛡️ Open Command Center
                    </a>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Security Footer -->
          <tr>
            <td style="background-color: #0a0f1d; padding: 18px 28px; border-top: 1px solid #1e293b; text-align: center;">
              <div style="font-size: 11px; color: #64748b; line-height: 1.5;">
                This is an automated real-time dispatch generated by the <strong>MoSJE Nirikshan Autonomous Monitoring Engine</strong>.<br>
                Sender: <code>{SMTP_FROM_EMAIL}</code> | Target: <code>{', '.join(SMTP_TO_EMAIL.split(','))}</code>
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

def build_geofence_breach_text(
    person_name: str,
    person_id: str,
    department: str,
    geofence_name: str,
    distance_meters: float,
    latitude: float,
    longitude: float,
) -> str:
    """Builds plain text fallback email."""
    now_ist = get_ist_time_str()
    return f"""=============================================================
🚨 CRITICAL SECURITY ALERT: GEOFENCE PERIMETER BREACH
Government of India - MoSJE Nirikshan Monitoring System
=============================================================

Monitored Personnel : {person_name} ({person_id})
Department/Unit     : {department}
Assigned Boundary   : {geofence_name}
Breach Status       : OUTSIDE GEOFENCE
Perimeter Distance  : {distance_meters:,.1f} meters outside perimeter
Live Coordinates    : {latitude:.6f}, {longitude:.6f}
Incident Timestamp  : {now_ist}

Google Maps Link    : https://www.google.com/maps?q={latitude},{longitude}
Command Center Link : http://localhost:5173/map

This is an automated dispatch from rajeshadhi2006@gmail.com.
============================================================="""

async def trigger_geofence_breach_email(
    person_name: str,
    person_id: str,
    department: str,
    geofence_name: str,
    distance_meters: float,
    latitude: float,
    longitude: float,
    timestamp_str: Optional[str] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """
    Evaluates cooldown debounce and sends instantaneous alert email when someone is out of geofence.
    """
    now = time.time()
    last_sent = _last_breach_email_times.get(person_id, 0.0)

    if not force and (now - last_sent < SMTP_COOLDOWN_SECONDS):
        remaining = int(SMTP_COOLDOWN_SECONDS - (now - last_sent))
        logger.debug(f"[SMTP DEBOUNCE] Skipped email for {person_id}; cooldown active for {remaining}s")
        return {
            "skipped": True,
            "reason": f"Cooldown active. Next email allowed in {remaining} seconds.",
        }

    # Record dispatch timestamp
    _last_breach_email_times[person_id] = now

    subject = f"🚨 GEOFENCE BREACH ALERT: {person_name} ({person_id}) is OUTSIDE perimeter"
    html_content = build_geofence_breach_html(
        person_name=person_name,
        person_id=person_id,
        department=department,
        geofence_name=geofence_name,
        distance_meters=distance_meters,
        latitude=latitude,
        longitude=longitude,
        timestamp_str=timestamp_str,
    )
    text_content = build_geofence_breach_text(
        person_name=person_name,
        person_id=person_id,
        department=department,
        geofence_name=geofence_name,
        distance_meters=distance_meters,
        latitude=latitude,
        longitude=longitude,
    )

    # Fire asynchronously
    res = await send_email_in_background(subject, html_content, text_content)
    return res

async def send_test_email(to_email: Optional[str] = None) -> Dict[str, Any]:
    """Sends an immediate test verification email to confirm SMTP connectivity."""
    target_recipients = [to_email.strip()] if to_email else [addr.strip() for addr in SMTP_TO_EMAIL.split(",") if addr.strip()]
    now_ist = get_ist_time_str()

    subject = "✅ MoSJE Nirikshan SMTP Live Telemetry Test"
    html = f"""<!DOCTYPE html>
<html>
<body style="background: #0f172a; color: #f8fafc; font-family: sans-serif; padding: 24px;">
  <div style="max-width: 550px; background: #1e293b; border-radius: 8px; border: 1px solid #334155; padding: 24px;">
    <h2 style="color: #38bdf8; margin-top: 0;">✅ SMTP Integration Verified</h2>
    <p>This is a live test notification from <strong>MoSJE Nirikshan Security Dispatch</strong>.</p>
    <ul>
      <li><strong>From:</strong> {SMTP_FROM_EMAIL}</li>
      <li><strong>To:</strong> {', '.join(target_recipients)}</li>
      <li><strong>SMTP Host:</strong> {SMTP_HOST}:{SMTP_PORT}</li>
      <li><strong>Timestamp:</strong> {now_ist}</li>
    </ul>
    <p style="color: #94a3b8; font-size: 13px;">Real-time automated geofence breach notifications are active and ready.</p>
  </div>
</body>
</html>"""
    text = f"✅ MoSJE Nirikshan SMTP Integration Verified\nFrom: {SMTP_FROM_EMAIL}\nTo: {', '.join(target_recipients)}\nTimestamp: {now_ist}"

    return await send_email_in_background(subject, html, text, target_recipients)
