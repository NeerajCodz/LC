"""Explicit entry point for cumulative lower Rose receipts."""
from argparse import ArgumentParser
from importlib import import_module

from ._source_lock import check_sources


STAGES = {
    "p5": ('serial_join', 'serial_contact', 'main', ()),
    "p2": ('serial_p2', 'serial_contact_p2', 'main', ('e876892c88b1fa9f229667156060e82a8a2a2e5652493faabe5a3ab1eb389496',)),
    "p0": ('serial_p0', 'serial_contact_p0', 'replay', ('bea59aa0dbdd1529be56d44131134b989153f4a0ba9a506d53981d1d3b9f164f',)),
    "p3": ('serial_p3', 'serial_contact_p3', "replay", ('a7d08e5ee2f25b9f809cd070e87036b19ea3d327759a085dbb10ccadd30b45a5',)),
    "p4b": ('serial_p4', 'serial_contact_p4', "replay", ('cfeb40c1aad550c9c4404cc2a7f80d535ad91e73e73c88cc679b4ac09cdf12e1',)),
    "w": ("serial_w", "serial_contact_w", "full_report", ("29628256abc6bcc9e1ce522da0f23b2bda288b56ac924636de2fe65e3e937232",)),
}


def main(argv=None):
    parser = ArgumentParser(description="Replay a cumulative static lower Rose prefix.")
    parser.add_argument("stage", choices=tuple(STAGES))
    parser.add_argument("mode", choices=("local", "sweep", "bvh"))
    args = parser.parse_args(argv)
    check_sources(args.stage)
    local, complete, method, pin = STAGES[args.stage]
    if args.mode == "local":
        report = import_module("." + local, __package__).local_report()
    else:
        verify = getattr(import_module("." + complete, __package__), method)
        report = verify(args.mode, *pin)
    from ..rose_p1.lower_p1 import serialize
    print(serialize(report))


if __name__ == "__main__":
    main()
