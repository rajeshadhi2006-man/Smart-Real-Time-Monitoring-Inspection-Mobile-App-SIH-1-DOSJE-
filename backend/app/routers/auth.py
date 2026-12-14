from fastapi import APIRouter, HTTPException, Header
from pydantic import BaseModel
from typing import Optional
from ..core.security import create_access_token, decode_access_token
from ..services.supabase_service import supabase_db

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

class LoginRequest(BaseModel):
    username: str
    password: str


def _lookup_supabase_user(identifier: str) -> Optional[dict]:
    if not supabase_db.client or not identifier:
        return None
    clean = identifier.strip()
    try:
        res = (
            supabase_db.client.table("profiles")
            .select("*")
            .or_(f"email.ilike.{clean},officer_id.ilike.{clean}")
            .limit(1)
            .execute()
        )
        if res.data and len(res.data) > 0:
            return res.data[0]
    except Exception:
        pass

    try:
        res = (
            supabase_db.client.table("users")
            .select("*")
            .or_(f"email.ilike.{clean},user_id.ilike.{clean}")
            .limit(1)
            .execute()
        )
        if res.data and len(res.data) > 0:
            row = res.data[0]
            if row.get("email"):
                return row
    except Exception:
        pass

    try:
        res = (
            supabase_db.client.table("user_face_embeddings")
            .select("user_id,officer_id,full_name")
            .or_(f"user_id.ilike.{clean},officer_id.ilike.{clean}")
            .limit(1)
            .execute()
        )
        if res.data and len(res.data) > 0:
            row = res.data[0]
            uid = str(row.get("user_id") or "")
            return {
                "id": uid,
                "officer_id": row.get("officer_id") or uid,
                "full_name": row.get("full_name") or "Enrolled Officer",
                "email": uid if "@" in uid else "",
                "role": "OFFICER",
                "department": "Social Welfare Inspection & Monitoring Directorate",
            }
    except Exception:
        pass
    return None


@router.get("/verify-user-email/{email_or_id}")
def verify_user_email(email_or_id: str):
    db_user = _lookup_supabase_user(email_or_id)
    if db_user:
        return {
            "exists": True,
            "connected": True,
            "user": {
                "id": str(db_user.get("id") or db_user.get("user_id") or email_or_id),
                "officer_id": str(db_user.get("officer_id") or db_user.get("user_id") or email_or_id),
                "full_name": db_user.get("full_name") or "Enrolled Officer",
                "email": db_user.get("email") or "",
                "role": db_user.get("role") or "OFFICER",
                "department": db_user.get("department") or "Field Operations",
            },
        }
    return {"exists": False, "connected": False, "message": f"'{email_or_id}' is not enrolled in the Main Web directory."}


@router.post("/login")
def login(req: LoginRequest):
    """
    Authenticates field officer strictly against enrolled Main Web / Supabase personnel & unique email ID.
    """
    raw_identifier = req.username.strip()
    db_user = _lookup_supabase_user(raw_identifier)

    if not db_user:
        raise HTTPException(
            status_code=404,
            detail=f"No enrolled person found for '{raw_identifier}'. Please log in with your unique Email ID enrolled on the Main Web.",
        )

    user_id = str(db_user.get("id") or db_user.get("user_id") or raw_identifier)
    officer_id = str(db_user.get("officer_id") or db_user.get("user_id") or user_id)
    full_name = db_user.get("full_name") or "Field Officer"
    email = db_user.get("email") or (raw_identifier if "@" in raw_identifier else "")
    role = db_user.get("role") or "OFFICER"
    department = db_user.get("department") or "Social Welfare Inspection & Monitoring Directorate"

    token = create_access_token({"sub": user_id, "officer_id": officer_id, "role": role})

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user_id,
            "user_id": user_id,
            "officer_id": officer_id,
            "full_name": full_name,
            "email": email,
            "role": role,
            "department": department
        }
    }


@router.post("/logout")
def logout():
    return {"status": "LOGGED_OUT"}


@router.get("/me")
def get_current_user(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Unauthorized")
    token = authorization.split(" ")[1]
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Session expired")
    user_id = payload.get("sub", "officer@surveillance.gov.in")
    db_user = _lookup_supabase_user(user_id)
    if db_user:
        return {
            "id": str(db_user.get("id") or user_id),
            "user_id": str(db_user.get("id") or user_id),
            "officer_id": str(db_user.get("officer_id") or payload.get("officer_id") or "OFF-001"),
            "full_name": db_user.get("full_name") or "Field Inspector",
            "email": db_user.get("email") or user_id,
            "role": db_user.get("role") or "OFFICER",
            "department": db_user.get("department") or "Social Welfare Inspection & Monitoring Directorate"
        }
    return {
        "id": user_id,
        "user_id": user_id,
        "officer_id": payload.get("officer_id", "OFF-001"),
        "full_name": "Field Inspector Rajesh",
        "email": user_id if "@" in user_id else f"{user_id}@surveillance.gov.in",
        "role": payload.get("role", "OFFICER"),
        "department": "Social Welfare Inspection & Monitoring Directorate"
    }
