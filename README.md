# Colovario Studio

Browser-based photo-to-paint-by-numbers prototype with a lightweight Node.js project API.

## Current implementation
- Responsive Turkish UI with JPG, PNG and WebP image input (20 MB limit).
- Image is downsampled to a bounded working resolution and composited on white.
- Image placement preserves aspect ratio: center crop or contain-with-white-margins.
- Perceptual CIELAB palette quantization runs in a Web Worker.
- Organic region boundaries receive two topology-safe corner-smoothing passes before physical-area merging, reducing isolated pixel-step artifacts while preserving narrow connected paths, concave channels and region connectivity.
- Minimum paintable area is converted from mm² using the selected physical canvas density; undersized regions are merged into the strongest adjacent color.
- Optional minimum and maximum region width and height limits are validated in physical millimeters. Oversized regions are flagged for brush splitting; undersized regions are flagged for neighbor merging. `0` disables each limit.
- Numbered PNG preview and high-resolution PNG export.
- Vector PDF export with the selected physical page dimensions and print line width.
- Interactive connected-region selection and merge into another palette color.
- Brush-based local recoloring to split or reshape regions, with undo history.
- Editable palette swatches and physical line-width control.
- Node.js API backed by SQLite for saving, listing, updating and deleting projects, including downscaled JPEG source images and generated template data (labels, palette and manual label positions), so saved sessions reopen without regeneration.
- Bearer-token protection can be enabled for remote API access; local server binds to loopback by default.
- Automated engine/API regression tests plus Chromium browser E2E tests in GitHub Actions.

## Run locally
Requires Node.js 22.13 or newer. Project metadata uses SQLite; source images are stored as private JPEG assets in `.data/assets`.

```bash
npm run check
npm test
npm start
```

Open http://127.0.0.1:3000. Image analysis and template generation happen in the browser. When a project is saved, its downscaled working source is uploaded as a JPEG so the project can restore its image later. Project metadata is stored in `.data/colovario.sqlite` and source/template assets in `.data/assets`; both are intentionally excluded from Git.

## Remote deployment
The API refuses to bind to a non-loopback host unless an API token is configured.

```bash
HOST=0.0.0.0 API_TOKEN='replace-with-a-long-random-secret' PORT=3000 npm start
```

The browser asks for the bearer token when the API returns 401 and keeps it only in the current tab session. Put the service behind HTTPS and a reverse proxy. This SQLite API is still a single-instance MVP; add account-level authorization, managed backups and rate limiting before public multi-user launch.

## Output limits
- PNG exports are raster images. The PDF export uses vector lines and physical page dimensions; printer-specific color management and margin calibration are not yet provided.

## Known next steps
1. Add more advanced label legibility controls.
2. Add color-distance threshold controls and palette optimization.
3. Improve topology repair and contour simplification.
4. Add user accounts, project revisions, backups and rate limiting for multi-user deployment.
5. Add golden-image comparisons for generated templates.
