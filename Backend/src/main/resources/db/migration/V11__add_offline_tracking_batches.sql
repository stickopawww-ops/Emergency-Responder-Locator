ALTER TABLE worker_gps_records ADD COLUMN device_id VARCHAR(128);

CREATE TABLE emergency_reports (
    id VARCHAR(36) PRIMARY KEY,
    type VARCHAR(80) NOT NULL,
    description VARCHAR(2000) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    accuracy DOUBLE PRECISION NOT NULL CHECK (accuracy >= 0),
    reported_at TIMESTAMP WITH TIME ZONE NOT NULL,
    reporter_role VARCHAR(30) NOT NULL,
    reporter_id BIGINT NOT NULL,
    received_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX idx_emergency_reports_reported_at
    ON emergency_reports(reported_at DESC);
