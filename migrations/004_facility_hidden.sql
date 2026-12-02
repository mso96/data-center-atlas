CREATE TABLE facility_hidden (
  facility_id TEXT PRIMARY KEY REFERENCES facilities(id) ON DELETE CASCADE,
  reason TEXT NOT NULL
) STRICT;
