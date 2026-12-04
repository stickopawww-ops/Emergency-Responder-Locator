(function (scope) {
  "use strict";

  scope.GINATILAN_MAP_CONFIG = Object.freeze({
    satelliteTileUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    satelliteAttribution:
      '<a href="https://www.esri.com/">Tiles © Esri</a> — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    satelliteCacheLimitBytes: 200 * 1024 * 1024,
    satelliteCacheBounds: {
      west: 123.30751031200009,
      south: 9.540777862000027,
      east: 123.3862736420001,
      north: 9.61432132400006
    },
    baseLayerStorageKey: "ginatilan-map-base-layer"
  });
})(self);
