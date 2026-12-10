CREATE TABLE IF NOT EXISTS responders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name VARCHAR(160) NOT NULL,
    phone VARCHAR(32) UNIQUE,
    password_hash VARCHAR(100),
    unit_type VARCHAR(80) NOT NULL,
    unit_name VARCHAR(160),
    base_station VARCHAR(240),
    approval_status VARCHAR(20) NOT NULL,
    rejection_reason VARCHAR(500),
    availability VARCHAR(20) NOT NULL,
    phone_verified BOOLEAN NOT NULL,
    active BOOLEAN NOT NULL,
    created_at TIMESTAMP NOT NULL,
    version BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    phone VARCHAR(32) NOT NULL,
    active BOOLEAN NOT NULL
);

CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id VARCHAR(100) NOT NULL,
    category VARCHAR(100) NOT NULL,
    description VARCHAR(2000),
    requester_phone VARCHAR(32),
    priority VARCHAR(20) NOT NULL,
    latitude DOUBLE,
    longitude DOUBLE,
    status VARCHAR(20) NOT NULL,
    assigned_responder_id INTEGER,
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL,
    version BIGINT NOT NULL DEFAULT 0,
    FOREIGN KEY (assigned_responder_id) REFERENCES responders(id)
);

CREATE TABLE IF NOT EXISTS incident_submissions (
    request_id VARCHAR(36) PRIMARY KEY,
    payload_hash VARCHAR(64) NOT NULL,
    incident_id INTEGER UNIQUE,
    FOREIGN KEY (incident_id) REFERENCES incidents(id)
);

CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash VARCHAR(64) PRIMARY KEY,
    role VARCHAR(30) NOT NULL,
    subject_id BIGINT NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS otp_challenges (
    id VARCHAR(36) PRIMARY KEY,
    purpose VARCHAR(30) NOT NULL,
    subject_id BIGINT,
    code_hash VARCHAR(100) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    attempts INTEGER NOT NULL,
    last_sent_at TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id BIGINT NOT NULL,
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id BIGINT,
    created_at TIMESTAMP NOT NULL,
    FOREIGN KEY (admin_id) REFERENCES admin_users(id)
);

CREATE INDEX IF NOT EXISTS idx_incidents_client_created
    ON incidents(client_id, created_at);
CREATE INDEX IF NOT EXISTS idx_incidents_assigned_created
    ON incidents(assigned_responder_id, created_at);
CREATE INDEX IF NOT EXISTS idx_incidents_status
    ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_subject
    ON auth_sessions(role, subject_id, revoked_at);
