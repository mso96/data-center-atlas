-- Retired facility URLs. Each old path permanently redirects to the facility's current
-- route and is never reallocated to another facility.
CREATE TABLE facility_redirects (
  path TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES facilities(id) ON DELETE CASCADE
) STRICT;
