"""Include dependency license texts with the Windows distribution."""
from importlib import metadata
from pathlib import Path
import sys

parts = ["TCL Soundbar Control - bundled third-party notices\n"]
parts.append("Lucide 1.88.0 SVG icons\n" + Path("public/ICONS-LICENSE.txt").read_text(encoding="utf-8"))
python_license = Path(sys.base_prefix) / "LICENSE.txt"
if python_license.exists():
    parts.append("Python\n" + python_license.read_text(encoding="utf-8"))
for distribution in sorted(metadata.distributions(), key=lambda item: item.metadata["Name"].lower()):
    texts = []
    for file in distribution.files or []:
        if any(word in file.name.lower() for word in ("license", "copying", "notice")) and ".dist-info/" in str(file).replace("\\", "/"):
            path = Path(distribution.locate_file(file))
            if path.is_file():
                texts.append(path.read_text(encoding="utf-8", errors="replace"))
    if texts:
        parts.append(distribution.metadata["Name"] + " " + distribution.version + "\n" + "\n".join(texts))
output = Path("dist/THIRD-PARTY-NOTICES.txt")
output.parent.mkdir(exist_ok=True)
output.write_text("\n\n" + ("\n\n" + "=" * 72 + "\n\n").join(parts), encoding="utf-8")

# Original geometric wave icon; no TCL artwork is redistributed.
from desktop.app import icon_image
Path("artifacts").mkdir(exist_ok=True)
icon_image().resize((256, 256)).save("artifacts/soundbar.ico", sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
