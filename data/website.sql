-- The website's simulated work orders: the same nine as the online demo. Used by app/website.py.
BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS roads (id INTEGER PRIMARY KEY, name TEXT NOT NULL, length_m INTEGER NOT NULL, area TEXT NOT NULL);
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
    (1, '2nd Avenue', 500, 'Anna Nagar'), (2, '3rd Avenue', 500, 'Anna Nagar'), (3, 'Usman Road', 500, 'T. Nagar'),
    (4, 'Dr. Muthulakshmi Road', 500, 'Chennai'), (5, '100 Feet Road', 500, 'Chennai');
INSERT OR IGNORE INTO jobs (id, road_id, dept, kind, start_date, days, from_m, to_m, finish_by) VALUES
    (1, 1, 'Corporation', 'lay', '2027-02-01', 3, 0, 500, NULL),
    (2, 1, 'Metrowater', 'dig', '2027-02-15', 5, 100, 300, NULL),
    (3, 1, 'Electricity', 'dig', '2027-02-22', 2, 350, 450, NULL),
    (4, 2, 'Electricity', 'dig', '2027-02-02', 4, 20, 185, NULL),
    (5, 3, 'Corporation', 'lay', '2027-02-04', 4, 0, 400, '2027-02-07'),
    (6, 3, 'Electricity', 'dig', '2027-02-05', 3, 150, 260, '2027-02-07'),
    (7, 4, 'Metrowater', 'dig', '2027-02-01', 2, 100, 210, NULL),
    (8, 4, 'Corporation', 'lay', '2027-02-10', 3, 10, 380, NULL),
    (9, 5, 'Electricity', 'dig', '2027-02-08', 3, 0, 170, NULL);
PRAGMA user_version = 1;
COMMIT;
