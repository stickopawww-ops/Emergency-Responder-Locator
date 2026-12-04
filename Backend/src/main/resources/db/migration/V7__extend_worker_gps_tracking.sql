ALTER TABLE worker_gps_records ADD COLUMN client_id VARCHAR(36);
ALTER TABLE worker_gps_records ADD COLUMN speed DOUBLE PRECISION;
ALTER TABLE worker_gps_records ADD COLUMN heading DOUBLE PRECISION;

CREATE UNIQUE INDEX idx_worker_gps_client_id
    ON worker_gps_records(client_id);

CREATE INDEX idx_worker_gps_recorded_at
    ON worker_gps_records(recorded_at);
