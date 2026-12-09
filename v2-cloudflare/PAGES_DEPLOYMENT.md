# Biz Snapshot SA V2 — Cloudflare Pages deployment

Create a **new** Cloudflare Pages project. Do not edit the existing V1 Pages project or the V1 Worker.

Use these settings:

- Project name: `biz-snapshot-sa-v2`
- Git repository: `dailypaywithjackie-blip/biz-snapshot-sa`
- Production branch: `v2-cloudflare`
- Root directory (advanced): `v2-cloudflare`
- Build command: `bash build-frontend.sh`
- Build output directory: `frontend/dist`
- Environment variable: `NODE_VERSION` = `22`

The build script reassembles the checked-in source parts, verifies the gzip archive, extracts the Vite app, installs dependencies, and runs `npm run build`.

The GitHub Actions build check has already succeeded on this branch:
https://github.com/dailypaywithjackie-blip/biz-snapshot-sa/actions/runs/48296130585

After the first Pages deployment, keep the generated `*.pages.dev` URL private until we finish login, CORS, payment entitlement, and stored-data end-to-end tests.

V1 remains on `main` and must not be connected to this new Pages project.
