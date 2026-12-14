UPDATE responders SET availability = 'BUSY' WHERE availability IN ('BREAK', 'OFF_DUTY');
UPDATE responders SET duty_since = NULL WHERE availability <> 'AVAILABLE';
