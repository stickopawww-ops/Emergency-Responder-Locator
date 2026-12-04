# Ginatilan offline map data

The five nearest-responder screens use local Leaflet assets, GeoJSON, and generated SVG road tiles. The service worker caches the map data and every tile for offline use after its first successful installation. Maps can zoom from 10 to 18; the local street tiles have native zooms through 16 and are enlarged for higher zooms.

## Sources and attribution

- Roads: OpenStreetMap map API extract for Ginatilan, Cebu, retrieved 2026-12-03. OpenStreetMap data is available under the Open Database License (ODbL). The map displays attribution to [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Ginatilan municipal and barangay boundaries: the 2023-10-24 NAMRIA boundary snapshot, enriched with PSA PSGC identifiers, from the [Philippine Barangay Boundaries repository](https://github.com/bendlikeabamboo/barangay-boundaries-repository), release `v2026.4.13.0`. Its repository data and software are distributed under the MIT license. This extract contains 14 barangays.
- Leaflet 1.9.4 is vendored in `../vendor/leaflet/` under the included BSD 2-Clause license.

The current data contains 332 OSM road ways and map tiles at zoom levels 9–16. Update or regenerate the extract with `scripts/build_ginatilan_map.py` after obtaining a fresh, bounded OSM XML extract and the corresponding barangay/municipality GeoJSON files.

Satellite imagery is provided by Esri World Imagery and is not included in the offline street-map bundle. Tiles viewed while online are cached within the municipal bounding box with a 200 MiB least-recently-used limit. Hybrid mode draws the locally bundled road GeoJSON and barangay labels over the imagery, so those overlays remain available offline. The configurable tile URL and Esri attribution are in the repository-root `map-layer-config.js`.
