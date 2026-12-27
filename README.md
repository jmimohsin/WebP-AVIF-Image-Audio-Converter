# WebP/AVIF Image & Audio Converter

Save WebP and AVIF images as PNG or JPG, scan pages for media, and open files in free Coders Hub tools.

## Convert and scan

Right-click any image to save it as PNG, JPG, or WebP, or open the popup to scan the active tab for images and audio sources and convert or export them locally.

## Permissions

- `contextMenus` — adds right-click menu entries for images and audio files.
- `downloads` — saves converted PNG/JPG/WebP images and original media files locally.
- `activeTab` — accesses the active tab when you click the toolbar icon.
- `scripting` — scans the active tab's DOM for images, CSS backgrounds, SVGs, and audio links when the popup opens.
- `host_permissions` (`<all_urls>`) — allows the background worker to fetch and convert cross-origin CDN images on right-click (`Save image as PNG/JPG/WebP`) without failing on missing CORS headers.

## Data and limits

Raster conversions run locally in an `OffscreenCanvas`. SVG conversions are normalized (adding `xmlns` and pixel dimensions from `viewBox` when needed) and rasterized locally via DOM `Image` + `<canvas>` with no extra permissions, then downloaded directly via the browser. HEIC/HEIF photos are handed off locally to Coders Hub's HEIC Converter (`heic-to-jpg-png`) for browser-side decoding. Opening a supported Coders Hub tool transfers the media locally via an expiring, tab-bound handoff (falling back to `?url=` only for short HTTP(S) links when direct transfer isn't available).
