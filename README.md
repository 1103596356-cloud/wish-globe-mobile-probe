# Isolated public wish read test

Read-only Node test host. Main branch keeps the separate static mobile probe.
Uses the existing Supabase publishable key and anonymous RLS; no login, SMS, admin key, or private account fields.
Start: node server.cjs
Tests: node tests/proxy.cjs
