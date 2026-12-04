import argparse
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path


MUNICIPALITY_PCODE = "PH0702225"
ZOOMS = range(9, 17)
TILE_SIZE = 256


def load_geojson(path):
    with open(path, encoding="utf-8") as source:
        return json.load(source)


def write_geojson(path, features):
    collection = {"type": "FeatureCollection", "features": features}
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as output:
        json.dump(collection, output, ensure_ascii=False, separators=(",", ":"))


def read_roads(osm_path):
    root = ET.parse(osm_path).getroot()
    nodes = {
        node.get("id"): (float(node.get("lon")), float(node.get("lat")))
        for node in root.findall("node")
    }
    roads = []
    for way in root.findall("way"):
        tags = {tag.get("k"): tag.get("v") for tag in way.findall("tag")}
        if "highway" not in tags:
            continue
        coordinates = [
            nodes[reference.get("ref")]
            for reference in way.findall("nd")
            if reference.get("ref") in nodes
        ]
        if len(coordinates) < 2:
            continue
        roads.append({
            "type": "Feature",
            "id": way.get("id"),
            "properties": {
                key: tags[key]
                for key in ("highway", "name", "ref", "surface", "bridge", "tunnel")
                if key in tags
            },
            "geometry": {"type": "LineString", "coordinates": coordinates},
        })
    return roads


def coordinates(geometry):
    if geometry["type"] == "GeometryCollection":
        for item in geometry["geometries"]:
            yield from coordinates(item)
        return
    pending = [geometry["coordinates"]]
    while pending:
        item = pending.pop()
        if item and isinstance(item[0], (int, float)):
            yield item
        else:
            pending.extend(reversed(item))


def tile_position(lon, lat, zoom):
    lat = max(min(lat, 85.05112878), -85.05112878)
    scale = 2 ** zoom
    x = (lon + 180.0) / 360.0 * scale
    y = (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * scale
    return x * TILE_SIZE, y * TILE_SIZE


def road_style(highway, zoom):
    scale = min(1.0, max(0.55, 0.7 + (zoom - 10) * 0.05))
    if highway in ("trunk", "primary"):
        return "#dfaa61", 3.4 * scale, "#fffdf8", 2.0 * scale
    if highway == "secondary":
        return "#e5bd7f", 2.8 * scale, "#fffdf8", 1.5 * scale
    if highway in ("path", "footway", "track", "cycleway", "steps"):
        return "#c9bea9", 1.1 * scale, None, 0
    return "#d6d0c4", 2.1 * scale, "#fffefa", 1.2 * scale


def build_tile(roads, zoom, tile_x, tile_y, path):
    paths = []
    tile_left = tile_x * TILE_SIZE
    tile_top = tile_y * TILE_SIZE
    for road in roads:
        points = [
            tile_position(lon, lat, zoom)
            for lon, lat in road["geometry"]["coordinates"]
        ]
        if not points:
            continue
        if (
            max(point[0] for point in points) < tile_left
            or min(point[0] for point in points) > tile_left + TILE_SIZE
            or max(point[1] for point in points) < tile_top
            or min(point[1] for point in points) > tile_top + TILE_SIZE
        ):
            continue
        data = " ".join(
            ("M" if index == 0 else "L") +
            f"{x - tile_left:.2f},{y - tile_top:.2f}"
            for index, (x, y) in enumerate(points)
        )
        highway = road["properties"]["highway"]
        casing, casing_width, fill, fill_width = road_style(highway, zoom)
        paths.append(
            f'<path d="{data}" fill="none" stroke="{casing}" '
            f'stroke-width="{casing_width:.2f}" stroke-linecap="round" '
            f'stroke-linejoin="round"/>'
        )
        if fill:
            paths.append(
                f'<path d="{data}" fill="none" stroke="{fill}" '
                f'stroke-width="{fill_width:.2f}" stroke-linecap="round" '
                f'stroke-linejoin="round"/>'
            )

    content = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" '
        'viewBox="0 0 256 256">'
        '<rect width="256" height="256" fill="#f3f1e9"/>'
        '<g clip-path="url(#tile-clip)">'
        + "".join(paths)
        + '</g><defs><clipPath id="tile-clip">'
        '<rect width="256" height="256"/></clipPath></defs></svg>'
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(
        description="Build compact offline Ginatilan boundary and road tiles."
    )
    parser.add_argument("--osm-xml", required=True, type=Path)
    parser.add_argument("--barangays-source", required=True, type=Path)
    parser.add_argument("--municipalities-source", required=True, type=Path)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "Citizen" / "map-data",
    )
    args = parser.parse_args()

    municipalities = [
        feature
        for feature in load_geojson(args.municipalities_source)["features"]
        if feature["properties"].get("ADM3_PCODE") == MUNICIPALITY_PCODE
        and feature["properties"].get("ADM2_EN") == "Cebu"
    ]
    barangays = [
        feature
        for feature in load_geojson(args.barangays_source)["features"]
        if feature["properties"].get("ADM3_PCODE") == MUNICIPALITY_PCODE
        and feature["properties"].get("ADM2_EN") == "Cebu"
    ]
    if len(municipalities) != 1 or not barangays:
        raise ValueError(
            f"Expected one Ginatilan municipality and its barangays; "
            f"found {len(municipalities)} municipality features and "
            f"{len(barangays)} barangay features."
        )

    municipality = municipalities[0]
    municipality["properties"] = {
        "name": municipality["properties"]["ADM3_EN"],
        "psgc_code": municipality["properties"]["ADM3_PCODE"],
        "source_date": municipality["properties"]["date"],
    }
    for feature in barangays:
        feature["properties"] = {
            "name": feature["properties"]["ADM4_EN"],
            "psgc_code": feature["properties"]["ADM4_PCODE"],
            "municipality": feature["properties"]["ADM3_EN"],
            "source_date": feature["properties"]["date"],
        }

    roads = read_roads(args.osm_xml)
    if not roads:
        raise ValueError("The OSM extract did not contain any complete road ways.")

    output = args.output
    write_geojson(output / "municipality.geojson", [municipality])
    write_geojson(output / "barangays.geojson", barangays)
    write_geojson(output / "roads.geojson", roads)

    positions = [
        point
        for feature in [municipality]
        for point in coordinates(feature["geometry"])
    ]
    min_lon = min(point[0] for point in positions)
    min_lat = min(point[1] for point in positions)
    max_lon = max(point[0] for point in positions)
    max_lat = max(point[1] for point in positions)
    tile_paths = []
    for zoom in ZOOMS:
        west, north = tile_position(min_lon, max_lat, zoom)
        east, south = tile_position(max_lon, min_lat, zoom)
        min_x = max(0, math.floor(west / TILE_SIZE) - 1)
        max_x = min(2 ** zoom - 1, math.floor(east / TILE_SIZE) + 1)
        min_y = max(0, math.floor(north / TILE_SIZE) - 1)
        max_y = min(2 ** zoom - 1, math.floor(south / TILE_SIZE) + 1)
        for tile_x in range(min_x, max_x + 1):
            for tile_y in range(min_y, max_y + 1):
                tile = Path("tiles") / str(zoom) / str(tile_x) / f"{tile_y}.svg"
                build_tile(roads, zoom, tile_x, tile_y, output / tile)
                tile_paths.append(f"/Citizen/map-data/{tile.as_posix()}")

    manifest = {
        "zoomLevels": [min(ZOOMS), max(ZOOMS)],
        "tilePaths": tile_paths,
        "tileCount": len(tile_paths),
        "barangayCount": len(barangays),
        "roadCount": len(roads),
        "municipality": "Ginatilan, Cebu",
    }
    with (output / "tile-manifest.json").open("w", encoding="utf-8") as file:
        json.dump(manifest, file, separators=(",", ":"))
        file.write("\n")
    print(
        f"Built {len(barangays)} barangay polygons, {len(roads)} OSM roads, "
        f"and {len(tile_paths)} offline tiles in {output}."
    )


if __name__ == "__main__":
    main()
