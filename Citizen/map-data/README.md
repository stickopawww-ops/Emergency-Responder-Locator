# Ginatilan offline map data

The nearest-responder screens, responder tracking map, and Admin Live Map use online OpenStreetMap tiles when connected, and automatically fall back to the bundled Ginatilan SVG street tiles when offline or when online tiles fail. The bounded tile bundle, GeoJSON, Leaflet, and application assets are available for offline use. The maps can zoom from 10 to 18; street tiles have native zooms through 16 and are enlarged for higher zooms.

## Sources and attribution

- Roads: OpenStreetMap map API extract for Ginatilan, Cebu, retrieved 2026-12-03. OpenStreetMap data is available under the Open Database License (ODbL). The map displays attribution to [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Ginatilan municipal and barangay boundaries: the 2023-10-24 NAMRIA boundary snapshot, enriched with PSA PSGC identifiers, from the [Philippine Barangay Boundaries repository](https://github.com/bendlikeabamboo/barangay-boundaries-repository), release `v2026.4.13.0`. Its repository data and software are distributed under the MIT license. This extract contains 14 barangays.
- Leaflet 1.9.4 is vendored in `../vendor/leaflet/` under the included BSD 2-Clause license.

The current data contains 332 OSM road ways and locally generated street tiles at zoom levels 9–16. These bundled tiles are generated from the bounded OSM extract and do not rely on bulk downloading from the public OSM tile service. Update or regenerate the extracts with `scripts/build_ginatilan_map.py` after obtaining a fresh, bounded OSM XML extract and the corresponding barangay/municipality GeoJSON files.

Satellite imagery is provided by [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9). Its ArcGIS Online item explicitly says this layer is not intended for offline tile export; the app does not cache or pre-download standard World Imagery tiles. Esri points to a separate [World Imagery (for Export)](https://www.arcgis.com/home/item.html?id=226d23f076da478bba4589e7eae95952) layer for offline use in ArcGIS applications. The imagery tile endpoint does not expose a verified acquisition date. No building-footprint or hydrography dataset is currently included, so those overlays are not fabricated. Tile URLs and attribution are configured in repository-root `map-layer-config.js`.
