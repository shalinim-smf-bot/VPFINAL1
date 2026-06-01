from pathlib import Path
import os


def _load_env_file(path: Path) -> None:
    if not path.exists():
        return

    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and not os.environ.get(key):
                os.environ[key] = value
    except Exception:
        pass


_SETTINGS_DIR = Path(__file__).resolve().parent
_PROJECT_ROOT = _SETTINGS_DIR.parent.parent

for candidate in (
    _SETTINGS_DIR.parent / ".env.local",
    _PROJECT_ROOT / ".env.local",
    _PROJECT_ROOT / "frontend" / ".env.local",
):
    _load_env_file(candidate)
