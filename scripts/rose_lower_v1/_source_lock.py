"""Implementation source-closure pins; receipt/report pins are separate."""
from hashlib import sha256
from pathlib import Path


SCRIPTS = Path(__file__).resolve().parent.parent

P1 = {
    "rose_p1/lower_p1.py": "37d8e24f189f4244f8efcad70a47945e67aa538cd5d0a3b0eb199b972aa590a7",
    "rose_p1/graft.py": "f97690f274913860fce543f97c377080954de586f86765ca80f317f02bcc124a",
    "rose_p1/p1_contact.py": "5b41de99c2f6bc68bb87468cbfd924ce7f0ed378d3ad103284e4b48b134fc69d",
}

P5 = {
    "rose_lower_v1/lower_p5.py": "bc8466a9addece44a7562a87dc42b5d88c6924c9f5a6bed25ab54fd6d52f7703",
    "rose_lower_v1/graft_p5.py": "6a9cacfa057767dcbf837e2ae4341b0f355ba4fb001bd42aa22d616711fe0feb",
    "rose_lower_v1/serial_join.py": "b4102f4239aade7502687ffdc1bf3b6890fdb2a1596202d4fb0ff593af82bf15",
    "rose_lower_v1/serial_contact.py": "3d1751da6e0875a40befadb29b747087a934712fb03d69e1c3c3459226529e32",
}

CLOSURES = {
    "p5": (P1, P5),
}

# Explicit, counted import/default reversals keep the isolated source
# provenance auditable without pretending the ported modules are byte-identical.
LEGACY = {
    "rose_p1/graft.py": ("9c93230f034f52502c07e7f9872b42152fe03400feccec2d4be855923ba8b936", (
        (b'from . import lower_p1 as p\n', b'import lower_p1 as p\n', 1),
        (b'from .lower_p1 import ', b'from lower_p1 import ', 1),
    )),
    "rose_p1/p1_contact.py": ("84644b02c61fcae65bc28e3a8be33004c2bd64016198a249baf190d790e301bf", (
        (b'from . import graft as g\n', b'import graft as g\n', 1),
        (b'from . import lower_p1 as p\n', b'import lower_p1 as p\n', 1),
        (b'from .lower_p1 import ', b'from lower_p1 import ', 1),
    )),
    "rose_lower_v1/graft_p5.py": ("268c49e9f3d473bcb067d6886f981643c8c2750493a855755c27fda9057e8e02", (
        (b'from . import lower_p5 as p\n', b'import lower_p5 as p\n', 1),
        (b'from .lower_p5 import ', b'from lower_p5 import ', 1),
    )),
}


def check_sources(stage):
    """Compare only fixed checkout source paths, before starting the donor."""
    for prefix in CLOSURES[stage]:
        for path, want in prefix.items():
            try:
                data = (SCRIPTS / path).read_bytes()
            except OSError as exc:
                raise ValueError(("source pin", path)) from exc
            if sha256(data).hexdigest() != want:
                raise ValueError(("source pin", path))
            if path in LEGACY:
                origin, changes = LEGACY[path]
                for ported, original, count in changes:
                    if data.count(ported) != count:
                        raise ValueError(("source import/default count", path))
                    data = data.replace(ported, original, count)
                if sha256(data).hexdigest() != origin:
                    raise ValueError(("isolated source provenance", path))
