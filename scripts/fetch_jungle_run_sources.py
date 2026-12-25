"""Download the CC0 Poly Haven glTFs used by the Jungle Run scenery build."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.parse import urlsplit

ASSETS = (
    "modular_wooden_pier", "fern_02",
    "rock_moss_set_01", "dead_tree_trunk_02", "wooden_crate_01", "tree_stump_01",
    "rock_face_02", "shrub_02", "shrub_03", "island_tree_01", "island_tree_02",
)
TEXTURES = ("mossy_stone_wall", "moss_wood", "forest_ground_04", "brown_mud_rocks_01", "dry_river_pebbles")
RAINFOREST_HDRI = "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/rainforest_trail_2k.hdr"
HEADERS = {"User-Agent": "WallFlash asset preparation/1.0"}
EXPLORER_URL = "https://grab3d.com/dl/jungle-explorer-rigged/jungle-explorer-rigged.glb"
EXPLORER_SHA = "b3c869c2f9c1f7c9b043e015455262b6dffa834ffbc29ed30e44ffe7bc0fa332"
MINT = {
    "stone-archway": ("bb13d7e418c330855d513e8472e7f58c802590497f5051cc7f91b0421a87a57d",
                      "13f4d75909587d6b4ebe871b5ec93b01e1e0f161e839d5d7f78ec5fa99802038"),
    "jungle-temple-ruins": ("d26431f8cea421a0a5809c315800ed60a6d09de90c0edc35a20fd61a8e14a0a8",
                           "52b8825be5f55acab974f4671235abfe9826517de35df24956355f18d858603f"),
    "rocky-waterfall": ("a4a3067a30ab4406d46f6b9fd6287d9ee8cd2df438a44a11c2745f5c8237a8ee",
                        "4894bc961777d18fb5c2fc45c48133157810069554bf7e6a51a36e48c24af5ef"),
}


def request(url):
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers=HEADERS), timeout=60) as response:
                return response.read()
        except HTTPError as error:
            if attempt == 2 or (error.code < 500 and error.code != 429):
                raise
        except (URLError, TimeoutError, ConnectionResetError):
            if attempt == 2:
                raise
        time.sleep(1 + attempt)


def download(destination, path, info):
    relative = Path(path)
    url = info["url"]
    if relative.is_absolute() or ".." in relative.parts or urlsplit(url).hostname != "dl.polyhaven.org":
        raise ValueError(f"Unexpected source path or URL: {path}")
    target = destination / relative
    checksum = info["md5"]
    if target.is_file() and hashlib.md5(target.read_bytes()).hexdigest() == checksum:
        return
    payload = request(url)
    if hashlib.md5(payload).hexdigest() != checksum:
        raise ValueError(f"Checksum mismatch for {url}")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(payload)


def fetch(recipe):
    root, name, model = recipe
    metadata = json.loads(request(f"https://api.polyhaven.com/files/{name}"))
    destination = root / name
    if model:
        main = metadata["gltf"]["1k"]["gltf"]
        files = {f"{name}.gltf": main, **main.get("include", {})}
    else:
        maps = [material_map for material_map in metadata if material_map.lower().startswith(("diff", "nor_gl", "arm"))]
        files = {f"{material_map.lower()}.jpg": metadata[material_map]["1k"]["jpg"] for material_map in maps}
    with ThreadPoolExecutor(max_workers=4) as workers:
        list(workers.map(lambda item: download(destination, *item), files.items()))
    return name, {path: info["url"] for path, info in files.items()}


def ready_glb(cache, name, url, checksum):
    filename = f"{name}.glb"
    target = cache / filename
    if not target.is_file() or hashlib.sha256(target.read_bytes()).hexdigest() != checksum:
        payload = request(url)
        if hashlib.sha256(payload).hexdigest() != checksum or payload[:4] != b"glTF":
            raise ValueError(f"The public GLB for {name} has changed. Review its source and checksum.")
        target.write_bytes(payload)
    return name, {filename: url}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    recipes = [(args.cache, name, True) for name in ASSETS] + [(args.cache, name, False) for name in TEXTURES]
    with ThreadPoolExecutor(max_workers=8) as workers:
        ready = [workers.submit(ready_glb, args.cache, "explorer", EXPLORER_URL, EXPLORER_SHA)]
        ready.extend(workers.submit(ready_glb, args.cache, name, f"https://cdn.mint.gg/owned-artifacts/{key}", sha)
                     for name, (key, sha) in MINT.items())
        backdrop = workers.submit(download, args.cache, "rainforest_trail.hdr",
                                  {"url": RAINFOREST_HDRI, "md5": "367d54be2b9e67b600e6c035f602f953"})
        manifest = {**dict(workers.map(fetch, recipes)), **dict(work.result() for work in ready)}
        backdrop.result()
        manifest["rainforest_trail"] = {"rainforest_trail.hdr": RAINFOREST_HDRI}
    (args.cache / "sources.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
