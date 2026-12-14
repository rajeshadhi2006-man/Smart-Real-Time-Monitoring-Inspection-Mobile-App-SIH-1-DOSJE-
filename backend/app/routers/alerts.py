import uuid
from fastapi import APIRouter
from pydantic import BaseModel
from typing import Optional
from ..core.websocket_manager import manager
from ..services.supabase_service import supabase_db

router = APIRouter(prefix="/api/alerts", tags=["Government Command Alerts"])


class AlertCreateRequest(BaseModel):
    user_id: str
    severity: str = "HIGH"
    alert_type: str = "FACE_ENROLLED_VERIFY"
    title: str
    description: str
    officer_id: Optional[str] = None
    user_name: Optional[str] = None


@router.get("")
def get_alerts():
    if supabase_db.client:
        try:
            res = supabase_db.client.table("alerts").select("*").order("created_at", desc=True).limit(50).execute()
            return res.data or []
        except Exception:
            pass
    return []


@router.post("")
async def create_alert(req: AlertCreateRequest):
    alert_id = str(uuid.uuid4())
    record = {
        "id": alert_id,
        "user_id": req.user_id,
        "user_name": req.user_name or req.user_id,
        "officer_id": req.officer_id or req.user_id,
        "severity": req.severity.upper(),
        "alert_type": req.alert_type.upper(),
        "title": req.title,
        "description": req.description,
        "status": "ACTIVE",
    }
    if supabase_db.client:
        try:
            supabase_db.client.table("alerts").insert(record).execute()
        except Exception:
            pass

    await manager.broadcast({
        "type": "ALERT_NEW",
        "event": "ALERT_NEW",
        "data": record,
    })
    return {"success": True, "alert": record}


@router.get("/my-alerts")
def get_my_alerts(user_id: Optional[str] = None):
    if supabase_db.client and user_id:
        try:
            res = supabase_db.client.table("alerts").select("*").eq("user_id", user_id).order("created_at", desc=True).limit(20).execute()
            return res.data or []
        except Exception:
            pass
    return []
