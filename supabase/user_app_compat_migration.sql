-- Optional additive compatibility tables for User App extended features
-- (Safe to run in Supabase SQL Editor on existing project ctmkpwwbdexwkakuqpat)
-- Note: The User App and Backend already work directly with existing tables
-- (profiles, inspections, projects, geofences, geofence_assignments, location_updates, alerts, verification_records).

CREATE TABLE IF NOT EXISTS public.assignments (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    assignment_id TEXT UNIQUE NOT NULL,
    assigned_user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    assigned_location TEXT,
    target_latitude DOUBLE PRECISION NOT NULL,
    target_longitude DOUBLE PRECISION NOT NULL,
    target_geohash TEXT,
    allowed_radius_meters DOUBLE PRECISION DEFAULT 200.0,
    start_time TEXT,
    end_time TEXT,
    evidence_requirement TEXT DEFAULT 'GEO_TAGGED_PHOTO',
    assigned_by TEXT DEFAULT 'State Command Center',
    status TEXT DEFAULT 'ACTIVE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.assignment_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evidence_id TEXT UNIQUE NOT NULL,
    assignment_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    image_url TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    geohash TEXT,
    gps_accuracy DOUBLE PRECISION,
    captured_at TIMESTAMPTZ,
    server_verified_at TIMESTAMPTZ DEFAULT NOW(),
    location_verified BOOLEAN DEFAULT true,
    verification_reason TEXT,
    submission_status TEXT DEFAULT 'VERIFIED',
    distance_meters DOUBLE PRECISION,
    device_info TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.voice_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR(128) UNIQUE NOT NULL,
    officer_id VARCHAR(128),
    voice_profile_id VARCHAR(64) UNIQUE,
    embedding JSONB NOT NULL,
    embedding_dimensions INT NOT NULL DEFAULT 192,
    model_name VARCHAR(128) NOT NULL DEFAULT 'speechbrain/spkrec-ecapa-voxceleb',
    model_version VARCHAR(64) NOT NULL DEFAULT 'ECAPA-TDNN-192',
    sample_count INT NOT NULL DEFAULT 3,
    passphrase TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.voice_verification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id VARCHAR(128) NOT NULL,
    score NUMERIC(6, 4) NOT NULL,
    threshold NUMERIC(6, 4) NOT NULL,
    result VARCHAR(32) NOT NULL,
    model_name VARCHAR(128) NOT NULL DEFAULT 'speechbrain/spkrec-ecapa-voxceleb',
    model_version VARCHAR(64) NOT NULL DEFAULT 'ECAPA-TDNN-192',
    processing_time_ms NUMERIC(10, 2),
    details TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_verification_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Unified assignments all" ON public.assignments;
CREATE POLICY "Unified assignments all" ON public.assignments FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Unified assignment_evidence all" ON public.assignment_evidence;
CREATE POLICY "Unified assignment_evidence all" ON public.assignment_evidence FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Unified voice_profiles all" ON public.voice_profiles;
CREATE POLICY "Unified voice_profiles all" ON public.voice_profiles FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Unified voice_logs all" ON public.voice_verification_logs;
CREATE POLICY "Unified voice_logs all" ON public.voice_verification_logs FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

DO $$ BEGIN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.assignments; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.assignment_evidence; EXCEPTION WHEN OTHERS THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.voice_profiles; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
