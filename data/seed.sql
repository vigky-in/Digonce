-- Simulated jobs. Road lengths are demo sections, not surveyed lengths.
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS roads (id INTEGER PRIMARY KEY, name TEXT NOT NULL, length_m INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY,
    road_id INTEGER NOT NULL REFERENCES roads(id),
    dept TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('dig', 'lay')),
    start_date TEXT NOT NULL,
    days INTEGER NOT NULL CHECK (days > 0),
    from_m INTEGER NOT NULL,
    to_m INTEGER NOT NULL CHECK (to_m > from_m),
    emergency INTEGER NOT NULL DEFAULT 0,
    finish_by TEXT
);
CREATE INDEX IF NOT EXISTS jobs_by_road ON jobs(road_id, start_date);
INSERT OR IGNORE INTO roads VALUES
    (1, '2nd Avenue', 500), (2, '3rd Avenue', 500), (3, 'Usman Road', 500),
    (4, 'LB Road', 500), (5, '100 Feet Road', 500);
INSERT OR IGNORE INTO jobs (id, road_id, dept, kind, start_date, days, from_m, to_m) VALUES
    (1, 1, 'Corporation', 'lay', '2027-02-01', 3, 0, 500),
    (2, 1, 'Electricity', 'dig', '2027-02-22', 2, 350, 450),
    (3, 2, 'Electricity', 'dig', '2027-02-02', 4, 0, 200),
    (4, 4, 'Corporation', 'lay', '2027-02-10', 3, 0, 300);
PRAGMA user_version = 1;
COMMIT;
