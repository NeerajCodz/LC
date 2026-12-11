#!/usr/bin/env python3
"""Build approved LC logo ZIPs with Python 3.9+ (standard library only).
Tested on CPython 3.9.25, 3.12.16, and 3.13.5.

Usage: python scripts/build-logo-bundles.py /path/outside/checkout/new-directory
"""

import argparse
import hashlib
import sys
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile, ZipInfo

# Exact release inputs. Leave the media and both READMEs pinned until a newly
# reviewed bundle updates these inputs and the corresponding archive hashes.
BUNDLES = {
    "lc-logo-static.zip": (
        "assets/logo",
        {
            "README.md": "2f8513257461ba0d0974a740224432e6c2c6bd5ad24a799fc14d7d317db76695",
            "lc-logo-approved.png": "93103511d70de605fabaeeb846e7d34180328d879084ce2ebb6f78b2178178dc",
            "lc-logo-ivory.png": "bc95e585a296c73519b7df574628cb37e187b23da523ec00f573032d6d42974f",
            "lc-logo-ivory.svg": "17c5b4a630b308136da4a5810985f789d7c6c2368d4182fb2202f3a1074d33e5",
            "lc-logo-mark.png": "b4b4b72bc5dac329b123bdd98f718e7c7ea93c34a497fc804f51f6f3592b804c",
            "lc-logo-mark.svg": "4f6773a0418cc22b95778b852e4d33924739ae9f498b5d64c711eefd281321d6",
            "lc-logo-transparent.png": "e0793bd3266cb85d32ddb9456605735410680d46cda45368786dd41a74af9e79",
            "lc-logo-transparent.svg": "3ce89a1ed08536a6844e5b32e3707ae740bcab02ec29bb72490ad9c0dd450c67",
        },
        "51f89e322969af8fdf37794a0fbb6f302c26a2a69cd2c68eac8de893d5de34bd",
    ),
    "lc-logo-animation.zip": (
        "assets/logo/animation",
        {
            "README.md": "1c4f1b38f4933e13485592ab729c375998cdbdd141b8e18b1cdb99b389902ca3",
            "build.py": "c9e3e863b07a7cbcbd3d829f6252e56763138429cd344fe7054985795171cff0",
            "checkpoints.png": "b4f86252165cd847c1ac7a375ad37f83c0566e6966b41fe0b8d6ce14c42e39d2",
            "lc-logo-continuous-30fps.mp4": "631a08d9368ef6e135a276ea9f3fb27040b9fed5fe1b01c31c1c9efd6ac79ee0",
            "lc-logo-continuous-ivory.svg": "6c060509ad415abe9bb4cc49e7f30cbb266c2c37f2dc4a6b2fa21af2f29e02e5",
            "lc-logo-continuous-transparent-30fps.webm": "ae01198397492b29bd641f4fefcc6601db88fe5f40a09589e3deb2e77d579ba2",
            "lc-logo-continuous-transparent.svg": "b4cd695849c0235187de686b189283d397f4807ece55e7d85146c71c359b3967",
            "timing.json": "af8d0b0c546a5ce7dbaaeb5ebdd2c22d0f157640c8b3ed592bd335c13b389c0a",
        },
        "069fe463bd4278a86b5ef985aad924e885d2d69c00440459fe5ead7e50dfc819",
    ),
}


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def manifest(entries):
    return "".join(f"{sha256(data)}  {name}\n" for name, data in sorted(entries.items())).encode("ascii")


def read_pinned(root, folder, expected):
    entries = {}
    for name, digest in expected.items():
        asset = root / folder / name
        if asset.resolve() != asset or not asset.is_file():
            raise ValueError(f"missing, nonregular, or linked input: {folder}/{name}")
        contents = asset.read_bytes()
        if sha256(contents) != digest:
            raise ValueError(f"input SHA-256 does not match the approved bytes: {folder}/{name}")
        entries[name] = contents
    return entries


def make_zip(entries):
    payload = {**entries, "SHA256SUMS": manifest(entries)}
    buffer = BytesIO()
    # Store already-compressed media without zlib- or host-dependent metadata.
    with ZipFile(buffer, "w", compression=ZIP_STORED) as archive:
        for name, data in sorted(payload.items()):
            member = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            member.create_system = 3
            member.external_attr = 0o100644 << 16
            archive.writestr(member, data)
    with ZipFile(buffer) as archive:
        if archive.namelist() != sorted(payload) or archive.testzip() is not None:
            raise ValueError("generated ZIP inventory or CRC does not match")
        if any(sha256(archive.read(name)) != sha256(data) for name, data in payload.items()):
            raise ValueError("generated ZIP member SHA-256 does not match")
    return buffer.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output_directory", type=Path, help="new directory outside this checkout")
    args = parser.parse_args()

    if sys.version_info < (3, 9):
        parser.exit(1, "build-logo-bundles: Python 3.9 or newer is required\n")

    root = Path(__file__).resolve().parents[1]
    try:
        requested = args.output_directory.absolute()
        if requested.is_symlink():
            raise ValueError("output directory must not be a symlink")
        if any(parent.is_symlink() and not parent.exists() for parent in requested.parents):
            raise ValueError("output directory must not have a dangling symlink parent")
        output = requested.resolve()
        if output.is_relative_to(root):
            raise ValueError("output directory must be outside this checkout")
        if output.exists():
            raise ValueError("output directory must not already exist")
        archives = {}
        for name, (folder, expected, archive_sha) in BUNDLES.items():
            data = make_zip(read_pinned(root, folder, expected))
            if sha256(data) != archive_sha:
                raise ValueError(f"archive SHA-256 does not match the approved bundle: {name}")
            archives[name] = data

        # Validate all inputs and outputs before creating any distribution files.
        output.mkdir(mode=0o700)
        for name, data in archives.items():
            (output / name).write_bytes(data)
        (output / "SHA256SUMS").write_bytes(manifest(archives))
    except (OSError, RuntimeError, ValueError) as error:
        parser.exit(1, f"build-logo-bundles: {error}\n")
    print(f"Built {len(archives)} verified logo bundles in {output}")


if __name__ == "__main__":
    main()
