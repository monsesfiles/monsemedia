-- Private owner desktop images in the existing STUDIO_PRIVATE_DB.
-- Import only verified owner assets via an authorized private management session.
-- Never expose the bytes in Git, public Pages assets, or client records.
CREATE TABLE IF NOT EXISTS mm_studio_desktop_images (
 slot TEXT PRIMARY KEY CHECK(slot IN ('ash','ash_walk','vision')),
 mime TEXT NOT NULL CHECK(mime IN ('image/webp','image/jpeg','image/png')),
 image_base64 TEXT NOT NULL CHECK(length(image_base64)<=1500000),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 verified_at TEXT NOT NULL
);
