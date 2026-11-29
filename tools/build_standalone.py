"""Spaja HTML, CSS i module u samostalnu stranicu bez spolja?njih fajlova.

Izmene se prave u src/, index.html i style.css. Ovaj alat zatim obnavlja
izvedeni demo-standalone.html; njega ne treba odr?avati ru?no.
"""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
html = (ROOT / "index.html").read_text(encoding="utf-8")
css = (ROOT / "style.css").read_text(encoding="utf-8")

# Prihvatamo i obi?an HTML zavr?etak taga i zapis koji koristi formatter.
html = re.sub(
    r'<link rel="stylesheet" href="./style.css"\s*/?>',
    lambda _: "<style>\n" + css + "\n</style>",
    html,
)

# Redosled je va?an: zavisnosti moraju biti definisane pre aplikacije.
modules = []
for name in ("ephemeris", "physics", "math", "collisions", "simulation", "asteroid", "objectShaders", "instruments", "observer", "render2d", "render3d", "telescope", "sceneScript", "sceneScriptEditor", "app"):
    source = (ROOT / "src" / f"{name}.js").read_text(encoding="utf-8")
    # Import mo?e zauzimati vi?e redova. U spojenom modulu vi?e nije potreban.
    source = re.sub(r"^import\s+[\s\S]*?;\s*", "", source, flags=re.M)
    source = re.sub(r"^export ", "", source, flags=re.M)
    modules.append(f"// ========= {name}.js =========\n" + source)

html = html.replace(
    '<script type="module" src="./src/app.js"></script>',
    '<script type="module">\n' + "\n\n".join(modules) + "\n</script>",
)
(ROOT / "demo-standalone.html").write_text(html, encoding="utf-8")
print("Built standalone:", len(html), "characters")
