"""Build the same unpacked-extension archive from the same runtime bytes."""
import json
import re
import subprocess
from pathlib import Path
from zipfile import ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
subprocess.run(["node", str(root / "scripts/center.cjs")], check=True)
source = root / "extension"
manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
version = manifest["version_name"]
# Explicit allowlist. Never ship profiles, test data, local logs or stale files.
files = ["manifest.json", "session.js", "page.css", "content.js", "options.html", "options.js"]
target = root / ".local" / f"Turndeck-{version}.zip"
target.parent.mkdir(exist_ok=True)
# Historical packages stay available for upgrade tests. Never displace a
# newer build from an old checkout, follow links or overwrite an archive.
archive_dir = target.parent / "archive"
previous = []
for old in target.parent.iterdir():
    match = re.fullmatch(r"Turndeck-([0-9]+)\.zip", old.name)
    if not match or old == target:
        continue
    if int(match[1]) >= int(version) or not old.is_file() or old.is_symlink() or archive_dir.is_symlink():
        raise ValueError(f"Check existing package before continuing: {old}")
    previous.append(old)
if previous:
    archive_dir.mkdir(exist_ok=True)

temporary = target.with_suffix(".zip.tmp")
with ZipFile(temporary, "w") as archive:
    for name in files:
        entry = ZipInfo(name)  # fixed zip epoch, no host timestamps or compression differences
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, (source / name).read_bytes())
with ZipFile(temporary) as archive:
    if archive.namelist() != files or any(archive.read(name) != (source / name).read_bytes() for name in files):
        raise ValueError("Packaged code differs from the build.")
temporary.replace(target)
for old in previous:
    destination = archive_dir / old.name
    index = 1
    while destination.exists() or destination.is_symlink():
        destination = archive_dir / f"{old.stem}-{index}.zip"
        index += 1
    old.rename(destination)
    print(f"Archived {old.name} in {destination}")
print(target)
