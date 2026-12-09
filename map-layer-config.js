(function (scope) {
  "use strict";

  scope.GINATILAN_MAP_CONFIG = Object.freeze({
    openStreetMapTileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    openStreetMapAttribution:
      '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
    offlineStreetTileUrl: "/Citizen/map-data/tiles/{z}/{x}/{y}.svg",
    offlineStreetAttribution:
      '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>',
    satelliteTileUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    satelliteAttribution:
      '<a href="https://www.esri.com/">Tiles © Esri</a> — Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community',
    satelliteCacheLimitBytes: 200 * 1024 * 1024,
    satelliteCacheBounds: {
      west: 123.30751031200009,
      south: 9.540777862000027,
      east: 123.3862736420001,
      north: 9.61432132400006
    }
  });
})(self);
