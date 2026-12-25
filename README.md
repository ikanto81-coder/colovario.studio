# Colovario Studio

Browser-based photo-to-paint-by-numbers prototype with a lightweight Node.js project API.

## Current implementation
- Responsive Turkish UI with JPG, PNG and WebP image input (20 MB limit).
- Image is downsampled to a bounded working resolution and composited on white.
- Image placement preserves aspect ratio: center crop or contain-with-white-margins.
- Perceptual CIELAB palette quantization runs in a Web Worker.
- Small connected regions are merged using the physical canvas area threshold.
- Numbered PNG preview and high-resolution PNG export.
- Vector PDF export with the selected physical page dimensions and print line width.
- Interactive connected-region selection and merge into another palette color.
- Brush-based local recoloring to split or reshape regions, with undo history.
- Editable palette swatches and physical line-width control.
- Optional Node.js API for saving, listing, loading and deleting project settings.
- Bearer-token protection can be enabled for remote API access; local server binds to loopback by default.
- Automated unit/API tests and GitHub Actions CI.

## Run locally
Requires Node.js 22.13 or newer. Project metadata uses SQLite; source images are stored as private JPEG assets in `.data/assets`.

```bash
npm run check
npm test
npm start
```

Open http://127.0.0.1:3000. The image processing itself happens in the browser; original photographs are not uploaded to the server. Project metadata is stored in `.data/colovario.sqlite` and image assets in `.data/assets`; both are intentionally excluded from Git.

## Remote deployment
The API refuses to bind to a non-loopback host unless an API token is configured.

```bash
HOST=0.0.0.0 API_TOKEN='replace-with-a-long-random-secret' PORT=3000 npm start
```

The browser asks for the bearer token when the API returns 401 and keeps it only in the current tab session. Put the service behind HTTPS and a reverse proxy. This SQLite API is still a single-instance MVP; add account-level authorization and managed backups before public multi-user launch. Use a managed database, account authentication, backups and rate limiting before public multi-user launch.

## Output limits
- PNG is a raster template preview, not a calibrated print/PDF file.

## Known next steps
1. Add interactive crop focal point and zoom.
2. Add color-distance threshold and perceptual palette editing.
3. Add label collision/legibility validation and manual label placement.
4. Add topology repair and contour simplification with tolerance.
5. Replace JSON storage with a database and add user accounts, project revisions and backups.
6. Add browser E2E tests and sample-image golden tests.
