CREATE TABLE incident_submissions (
    request_id VARCHAR(36) PRIMARY KEY,
    payload_hash VARCHAR(64) NOT NULL,
    incident_id BIGINT UNIQUE REFERENCES incidents(id)
);
