"""Build the same unpacked-extension archive from the same runtime bytes."""
import json
from pathlib import Path
from zipfile import ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
source = root / "extension"
manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
version = manifest["version_name"]
build = manifest["version"]
if not version.isascii() or not version.isdecimal() or str(int(version)) != version:
    raise ValueError("The product version must be one nonnegative integer.")
if build.split(".")[0] != version or build != json.loads((root / "package.json").read_text())["version"]:
    raise ValueError("Version name, browser update number and package metadata disagree.")

# Explicit allowlist. Never ship profiles, test data, local logs or stale files.
files = ["manifest.json", "session.js", "page.css", "content.js", "options.html", "options.js"]
target = root / ".local" / f"Turndeck-{version}.zip"
target.parent.mkdir(exist_ok=True)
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
print(target)
