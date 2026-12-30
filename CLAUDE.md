# CLAUDE.md

## Current application and deployment

This repository uses Svelte 5, TypeScript, Vite and OpenLayers for the public map and separate admin build. The approved public-map UI is preserved. Admin uses Django, PostgreSQL and private object storage, with password-only approved accounts. Production map is https://survey.energytech.id/ and administration is https://survey.energytech.id/admin/.

- `npm ci`, `npm run build`, `npm test`: public build and unit checks.
- `npm run build:admin`: admin type check and build.
- `npm run test:e2e`: browser checks.
- `npm run admin:connect`: read the restricted production DB connection from the VPS over SSH (Tailscale) and save it privately.
- `npm run admin:local`: local admin on 127.0.0.1:8130/admin/; it opens a private SSH tunnel to the VPS and shares production PostgreSQL, photos (read-only; upload stays in production admin), accounts, drafts and publications. No automatic migration/import or SQLite fallback.
- `node scripts/admin-local.mjs test survey delivery --noinput`: backend checks after installing the local virtual environment.

Production runs on the VPS: a push to `master` deploys only through the `Deploy Surveey VPS` GitHub Actions workflow (`.github/workflows/deploy-vps.yml`, docs/autodeploy-vps.md). The three Railway services are a dormant fallback holding the pre-migration snapshot; their GitHub autodeploy triggers are off and their database roles cannot log in, so Railway does not build on push (re-enabling is in docs/return-to-railway.md). For the Railway topology, keep the service-specific Dockerfile settings: `server/deploy/Dockerfile.railway-public-map`, `server/deploy/Dockerfile.admin`, and `server/deploy/Dockerfile.public-data`. The public-map service reverse-proxies admin and published data to private services. Never substitute the legacy static image for this production topology. See README.md, docs/railway-deployment.md and docs/admin-operations.md for current commands and boundaries.

Private `.local/`, SSH keys, environment files, credentials, generated builds and OCR crops are ignored. Do not commit them. Backend tests use the explicit isolated `config.test_settings` module and never load the production connection. Public Vite development proxies published GeoJSON/media to production; preview/legacy fixtures keep their local snapshots. Preserve the original public controls and other approved UI. Text remains Indonesian; comments explain reasoning, and commit subjects are plain imperative sentences.

## Legacy map and survey data

`.claude/rules/legacy.md` covers `legacy.html`, `custom.js`, the OpenLayers layers and styles, the point data model in `data/points.geojson`, photo names, the batch import scripts and the `Caddyfile` rules. Claude Code loads it when you open one of those files. Read it first for a question about survey data, statuses or counts.
