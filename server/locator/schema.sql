-- PostgreSQL + PostGIS Schema for Eko Kiosk Banking CSP Locator
-- Enables accurate geospatial radius queries (ST_DWithin / ST_Distance) and structured schedule evaluation.

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS csps (
    id                VARCHAR(64) PRIMARY KEY,
    csp_code          VARCHAR(40) UNIQUE NOT NULL,
    name              VARCHAR(160) NOT NULL,
    latitude          DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude         DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    geog              GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (
                          ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
                      ) STORED,
    address           TEXT NOT NULL,
    locality          VARCHAR(120),
    landmark          VARCHAR(160),
    city              VARCHAR(80) NOT NULL,
    state             VARCHAR(80) NOT NULL DEFAULT 'Haryana',
    pincode           VARCHAR(10) NOT NULL,
    phone             VARCHAR(32),
    -- Supports single interval, multiple intervals per day, or per-weekday JSON schedule
    operating_hours   JSONB,
    working_days      VARCHAR(80),
    sunday_open       BOOLEAN NOT NULL DEFAULT FALSE,
    -- Array of ISO dates ('YYYY-MM-DD') or objects { date, name, closed, operatingHours }
    holiday_schedule  JSONB NOT NULL DEFAULT '[]'::jsonb,
    special_schedules JSONB NOT NULL DEFAULT '{}'::jsonb,
    timezone          VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    status            VARCHAR(32) NOT NULL DEFAULT 'OPEN'
                          CHECK (status IN ('OPEN', 'CLOSED', 'TEMPORARILY_UNAVAILABLE', 'UNKNOWN')),
    status_reason     TEXT,
    services          JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_mock           BOOLEAN NOT NULL DEFAULT FALSE,
    last_verified_at  TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_csps_geog ON csps USING GIST (geog);
CREATE INDEX IF NOT EXISTS idx_csps_pincode ON csps (pincode);
CREATE INDEX IF NOT EXISTS idx_csps_status ON csps (status);
CREATE INDEX IF NOT EXISTS idx_csps_locality ON csps (LOWER(locality));

-- Customer-submitted reports & feedback (stored for operator/admin review; never auto-mutates official CSP status)
CREATE TABLE IF NOT EXISTS csp_feedback (
    id                VARCHAR(64) PRIMARY KEY,
    csp_id            VARCHAR(64) NOT NULL REFERENCES csps(id) ON DELETE CASCADE,
    feedback_type     VARCHAR(32) NOT NULL
                          CHECK (feedback_type IN ('CLOSED', 'WRONG_LOCATION', 'HARD_TO_FIND', 'HOURS_WRONG', 'OTHER')),
    rating            SMALLINT CHECK (rating BETWEEN 1 AND 5),
    note              VARCHAR(500),
    review_status     VARCHAR(24) NOT NULL DEFAULT 'PENDING_REVIEW'
                          CHECK (review_status IN ('PENDING_REVIEW', 'VERIFIED', 'DISMISSED')),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_csp_feedback_csp_id ON csp_feedback (csp_id, created_at DESC);

-- Reference geospatial query used by PostgresCspRepository:
-- SELECT id, csp_code, name, latitude, longitude, address, locality, city, state, pincode,
--        phone, operating_hours, working_days, sunday_open, holiday_schedule, special_schedules,
--        timezone, status, status_reason, services, last_verified_at,
--        ROUND((ST_Distance(geog, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography) / 1000.0)::numeric, 2) AS distance_km
-- FROM csps
-- WHERE ST_DWithin(geog, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $3 * 1000.0)
-- ORDER BY distance_km ASC;
