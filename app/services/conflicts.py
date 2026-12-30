"""Compare inclusive working days and half-open road segments [from_m, to_m)."""

SQL = """
WITH spans AS (
    SELECT *, date(start_date, '+' || (days - 1) || ' days') AS end_date
    FROM jobs WHERE road_id = (SELECT road_id FROM jobs WHERE id = :job_id)
)
SELECT
    CASE
        WHEN a.start_date <= b.end_date AND b.start_date <= a.end_date THEN 'crews_overlap'
        WHEN a.kind = 'dig' AND b.kind = 'dig' THEN 'coordinate'
        ELSE 'road_cut'
    END AS type,
    b.id AS job_id, b.dept, max(a.from_m, b.from_m) AS from_m, min(a.to_m, b.to_m) AS to_m
FROM spans a
JOIN spans b ON b.road_id = a.road_id AND b.id != a.id AND b.from_m < a.to_m AND a.from_m < b.to_m
WHERE a.id = :job_id AND (
    (a.start_date <= b.end_date AND b.start_date <= a.end_date)
    OR (a.kind = 'dig' AND b.kind = 'dig')
    OR (a.kind = 'dig' AND b.kind = 'lay' AND a.start_date > b.end_date)
    OR (a.kind = 'lay' AND b.kind = 'dig' AND b.start_date > a.end_date)
)
ORDER BY b.start_date, b.id
"""


def find_conflicts(db, job_id):
    return [dict(row) for row in db.execute(SQL, {"job_id": job_id})]
