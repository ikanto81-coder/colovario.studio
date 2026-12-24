# Colovario Studio

Browser-based photo-to-paint-by-numbers prototype with a lightweight Node.js project API.

## Current implementation
- Responsive Turkish UI with JPG, PNG and WebP image input (20 MB limit).
- Image is downsampled to a bounded working resolution and composited on white.
- Image placement preserves aspect ratio: center crop or contain-with-white-margins.
- Perceptual CIELAB palette quantization runs in a Web Worker.
- Small connected regions are merged using the physical canvas area threshold.
- Numbered PNG template preview and export.
- SVG cut-line export with physical dimensions in centimeters.
- HPGL plotter export using 40 plotter units per millimeter.
- Optional Node.js API for saving, listing, loading and deleting project settings.
- Bearer-token protection can be enabled for remote API access; local server binds to loopback by default.
- Automated unit/API tests and GitHub Actions CI.

## Run locally
Requires Node.js 20 or newer.

```bash
npm run check
npm test
npm start
```

Open http://127.0.0.1:3000. The image processing itself happens in the browser; original photographs are not uploaded to the server. Project API data is stored in `.data/projects.json` and is intentionally excluded from Git.

## Remote deployment
The API refuses to bind to a non-loopback host unless an API token is configured.

```bash
HOST=0.0.0.0 API_TOKEN='replace-with-a-long-random-secret' PORT=3000 npm start
```

The browser asks for the bearer token when the API returns 401 and keeps it only in the current tab session. Put the service behind HTTPS and a reverse proxy. This lightweight JSON-file API is a single-instance MVP, not a multi-user production database. Use a managed database, account authentication, backups and rate limiting before public multi-user launch.

## Export and manufacturing limits
- SVG/HPGL contain the outer boundary and boundaries between different numbered regions.
- Image geometry is mapped to the selected physical aspect ratio without stretching.
- The current region simplification/merge logic is pixel-grid based; it does not yet enforce minimum neck width, tool diameter, kerf compensation, bridge strength, or material-specific tolerances.
- HPGL unit assumptions vary by machine/controller and must be confirmed.
- PNG is a raster template and is not a calibrated print file.
- No physical laser-cut validation has been performed. Do not send these files directly to production without CAM inspection and a test cut.

## Known next steps
1. Add interactive crop focal point and zoom.
2. Add color-distance threshold and perceptual palette editing.
3. Add label collision/legibility validation and manual label placement.
4. Add topology repair, contour simplification with tolerance, and minimum feature/neck-width checks.
5. Add calibrated print/PDF output and machine profiles for SVG/HPGL.
6. Replace JSON storage with a database and add user accounts, project revisions and backups.
7. Add browser E2E tests, sample-image golden tests and real laser/CAM validation.
