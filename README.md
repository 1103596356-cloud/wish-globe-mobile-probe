# Task03 isolated replies — security revision

Existing anonymous wishes endpoint is preserved. User JWT is required for writes and photos.

New files require server-verified sharp processing, immutable cloud read-back and HMAC attestation. No service_role is used. The attestation key exists only in Render environment/private DB, never in this repo.

Server-enforced rules: no self replies; one new reply per user/wish in a rolling seven-day window. Parent row locks serialize concurrent requests. Historic self tests are legacy_test=true and preserved.

Run node tests/proxy.cjs (also runs image and isolated handler checks). Synthetic transport/SQL fixtures do not establish real two-user or mobile acceptance. See local task03 audit report for actual acceptance.
