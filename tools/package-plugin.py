"""Build the public draft from an explicit, reviewable set of source files."""
from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
plugin = root / "plugin"
files = (
    "plugin.json",
    "mcp.json",
    "assets/framelab.png",
    "assets/framelab-dark.png",
    "assets/hugeicons-license.txt",
    "skills/framelab/SKILL.md",
    "skills/framelab/agents/openai.yaml",
    "skills/framelab/assets/framelab-64.png",
    "skills/framelab/assets/framelab-512.png",
    "skills/framelab/assets/hugeicons-license.txt",
)
manifest = json.loads((plugin / "plugin.json").read_text(encoding="utf-8"))
version = manifest["version"]
if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
    raise ValueError("Expected a numeric release version")
fields = manifest["extensions"]["com.openai"]
if "apps" in manifest or "apps" in fields:
    raise ValueError("Do not include private app bindings")
server = json.loads((plugin / "mcp.json").read_text(encoding="utf-8"))["mcpServers"]["framelab"]
auth = server["extensions"]["com.openai"]["auth"]
if auth.get("type") != "oauth":
    raise ValueError("FrameLab uses a protected server")
out = root / "build" / f"FrameLab-{version}-draft.zip"
out.parent.mkdir(exist_ok=True)
with ZipFile(out, "w") as archive:
    for name in sorted(files):
        path = plugin / name
        if not path.resolve().is_relative_to(plugin.resolve()) or path.is_symlink():
            raise ValueError(f"Refusing external asset {name}")
        data = path.read_bytes()
        if name.endswith((".json", ".yaml", ".md")) and re.search(
            rb'"(?:clientSecret|privateKey|access_token|refresh_token)"\s*:|BEGIN .*PRIVATE KEY', data
        ):
            raise ValueError(f"Check for credentials in {name}")
        entry = ZipInfo(name)
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
with ZipFile(out) as archive:
    if archive.testzip() is not None or sorted(archive.namelist()) != sorted(files):
        raise RuntimeError("Invalid release archive")
print(out.name, sha256(out.read_bytes()).hexdigest())
if not auth.get("client", {}).get("mode"):
    print("Draft only. OAuth client registration is incomplete.")
if not fields["review"].get("demo_recording_url"):
    print("Draft only. A verified walkthrough URL is required.")
