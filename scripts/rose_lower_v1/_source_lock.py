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

P2 = {
    "rose_lower_v1/lower_p2.py": "59638565fc8e208c09bbacde6c0da7bb0d69de78d98ab3f14adae0c8ac13d9c9",
    "rose_lower_v1/graft_p2.py": "e9100cc5cb4d3369c3d03b91056af88d5291b17172b8c2014a4448c56332bc89",
    "rose_lower_v1/serial_p2.py": "b003bf2604ce543e1565a5ae04dad7449a9674f7ddb3906f2765b2aaccb4b400",
    "rose_lower_v1/serial_contact_p2.py": "2acfcb4be34c0dd79d05448d6405ad9b99e203828783db456cf3e9f856b6c24e",
}

P0 = {
    "rose_lower_v1/lower_p0.py": "369be9497dfc746819dfc8bdd6d437e8acdf87a162440d4a2286905b18fc7c75",
    "rose_lower_v1/graft_p0.py": "7dfbc797642260ef23be4da991915bc6e3c040b8e510adbc393e4c60df0870b1",
    "rose_lower_v1/serial_p0.py": "d82a218e08b16d0a4b855acea12b3d18885f2656686f578fcff4eef65454f50f",
    "rose_lower_v1/serial_contact_p0.py": "b4b958738e5dd622cf765777e53c87a9aba280af6a41b35f263807c761e44de6",
}

# The isolated lower_p3 loader SHA-256 was ec881c53f6e7b32fd9eb5cc589e3344c9f16cbe4c0a22c95be76ab3c03a7294a.
# The donor now uses the public one-read source bridge; the live pin is below.
P3 = {
    "rose_lower_v1/lower_p3.py": "4c495c58cf006eb50ea8db96b0a12376bcd2c56993f4c6cc1a87f2970bf8dac9",
    "rose_lower_v1/graft_p3.py": "85e81a1f622e70cf305e5a667e74c770b4fdf600656d3322fe61c19aad3e1bee",
    "rose_lower_v1/serial_p3.py": "5cb14a6f25d31122fd4afa36ff9d235cfb26513ec9bae0c1a11a465b6cbcf3d8",
    "rose_lower_v1/serial_contact_p3.py": "a43a69d23c4ce42775dd615c1584c9190944420d592e5efeef9d055f7909410e",
}

# The isolated lower_p4 loader SHA-256 was 535b8bf09198a1800c3f19a67d2951ff717b39ada0163acf3e4cff7e99573029.
# The donor now uses the public one-read source bridge; the live pin is below.
P4B = {
    "rose_lower_v1/lower_p4.py": "4e61cfa251260d95ffaca8206fc61248d960e1d73d09451ba9731ed44e72ff01",
    "rose_lower_v1/graft_p4.py": "c0deed25af0b455626bb2db389207a27465cb9a8a0f8fbeeb449ca91356e8845",
    "rose_lower_v1/serial_p4.py": "dd97e05d86a294ce8f37acf5d72bb75aaa14d478dd9a8395ac658c9179bde31e",
    "rose_lower_v1/serial_contact_p4.py": "12b0d1ead5d33b86de1e1165af863d1944bc0a8d7926782f972806194160d5f1",
}

# Isolated W donor loader before the one-read bridge:
# af8c3da1c047787342a97a3ee06d4f61b890e21e0cb9376184320f4a03ddb852
W = {
    "rose_lower_v1/lower_wyx.py": "62fccdf5d9d73b62b3ba96789891c4810ecfae7bd4d7dd657946958f71f2be42",
    "rose_lower_v1/graft_w.py": "bde3cbfba9a670fabbd318d03704eb058fadd2e0526cb6d1c62fd77924c90b58",
    "rose_lower_v1/wyx_contact.py": "b814fb7070058ecbef41c261c1a980c5461358446e082ddef8100c15a732978a",
    "rose_lower_v1/w_receipt_codec.py": "908f91bca6da09136a0fca05800e6bea3df817906ee0358e8771fa9cee8048a4",
    "rose_lower_v1/serial_w.py": "70d6d1f39a61d1cc3721e81b0e1ce95dbdd45debe53bce1b40ed918a4f6d114c",
    "rose_lower_v1/serial_contact_w.py": "1b16258ed787d229f3f1cac2ca2efa81feb7aa3198de10f9f55e5ac81f832447",
}


CLOSURES = {
    "p5": (P1, P5),
    "p2": (P1, P5, P2),
    "p0": (P1, P5, P2, P0),
    "p3": (P1, P5, P2, P0, P3),
    "p4b": (P1, P5, P2, P0, P3, P4B),
    "w": (P1, P5, P2, P0, P3, P4B, W),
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
    "rose_lower_v1/lower_p2.py": ("bd20bdb55483f2c6a36dc800d942907cab147ebe7eca994299e0d963b818050e", (
        (b'from ..rose_p1 import lower_p1 as src\n', b'import lower_p1 as src\n', 1),
        (b'from . import graft_p2 as g\n', b'import graft as g\n', 1),
        (b'from ..rose_p1 import p1_contact as c\n', b'import p1_contact as c\n', 1),
        (b'from ..rose_p1.lower_p1 import ', b'from lower_p1 import ', 1),
    )),
    "rose_lower_v1/graft_p2.py": ("035097e4da1da395f9c333555141993ffa5a2bce7038990e9724404a8c60f3b9", (
        (b'from ..rose_p1 import lower_p1 as p\n', b'import lower_p1 as p\n', 1),
        (b'from ..rose_p1.lower_p1 import ', b'from lower_p1 import ', 1),
        (b'delta=B >> 28', b'delta=p.DELTA', 2),
    )),
    "rose_lower_v1/graft_p0.py": ("5ea80627ec00d15e5bd1f9dbf31d47bab482e4e9210022eb01e6127cae4d4dd2", (
        (b'from . import lower_p0 as p\n', b'import lower_p0 as p\n', 1),
        (b'from .lower_p0 import ', b'from lower_p0 import ', 1),
    )),
    "rose_lower_v1/graft_p3.py": ("fd0654e94b55cbc0d025bdc693d1fa7c439ae2163637cac04a7e91b604d53607", (
        (b'from . import lower_p3 as p\n', b'import lower_p3 as p\n', 1),
        (b'from .lower_p3 import ', b'from lower_p3 import ', 1),
    )),
    "rose_lower_v1/graft_p4.py": ("09b20735bac01a9261dd99a8c0b3e2dbfeee05c8f3d3a0dfdbc14aa503ada91f", (
        (b'from . import lower_p4 as p\n', b'import lower_p4 as p\n', 1),
        (b'from .lower_p4 import ', b'from lower_p4 import ', 1),
    )),
    "rose_lower_v1/graft_w.py": ("476f1032af64b358c0ce4354a67d71924a86123d5e71ee3e5b1fcedae1b4b19d", (
        (b'from . import lower_wyx as p\n', b'import lower_wyx as p\n', 1),
        (b'from .lower_wyx import ', b'from lower_wyx import ', 1),
    )),
    "rose_lower_v1/wyx_contact.py": ("d66e8b500a40e46209e03669a04e8a1e627fe359779916008cc1c4dccbc6cdd2", (
        (b'from . import graft_w as g\n', b'import graft as g\n', 1),
        (b'from . import lower_wyx as p\n', b'import lower_wyx as p\n', 1),
        (b'from .lower_wyx import ', b'from lower_wyx import ', 1),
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
