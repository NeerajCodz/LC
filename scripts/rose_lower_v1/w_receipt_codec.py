"""Bounded, local-only number projection. Legacy serializers are untouched."""
import math
import re
from fractions import Fraction as Q

LEGACY = 10**4300
LIMIT = 10**8192
MAX_HEX = len(format(LIMIT-1, "x"))
HEX = re.compile(r"(?:0|-?[1-9a-f][0-9a-f]*)")


def require(test, why):
    if not test:
        raise ValueError(why)


def project(data):
    checks=data["checks"]
    require("volume6" in checks and "volume6HexV1" not in checks,"volume codec applied exactly once")
    rows=checks["volume6"]
    require(type(rows) in (tuple,list) and len(rows)==2 and
            all(type(q) in (int,Q) for q in rows),"two exact casts")
    ints=[(q.numerator,q.denominator) for q in rows]
    require(all(abs(v)<LIMIT for row in ints for v in row),"bounded volume magnitude")
    if all(abs(v)<LEGACY for row in ints for v in row):
        return data
    new={k:v for k,v in checks.items() if k!="volume6"}
    new["volume6HexV1"]=[[format(v,"x") for v in row] for row in ints]
    return {**data,"checks":new}


def decode_hex(v):
    require(type(v) is str and len(v)<=MAX_HEX+1 and HEX.fullmatch(v) is not None,
            "bounded canonical lower-case hex integer")
    n=int(v,16)
    require(abs(n)<LIMIT,"bounded volume magnitude")
    return n


def read(data):
    checks=data["checks"]
    old,new="volume6" in checks,"volume6HexV1" in checks
    require(old!=new,"exclusive volume field")
    rows=checks["volume6" if old else "volume6HexV1"]
    require(type(rows) is list and len(rows)==2,"two exact casts")
    pairs=[]
    for row in rows:
        if old and type(row) is int:
            n,d=row,1
        else:
            require(type(row) is list and len(row)==2,"canonical ratio")
            if old:
                n,d=row
                require(type(n) is int and type(d) is int,"canonical decimal integer")
            else:
                n,d=map(decode_hex,row)
        require(d>0 and math.gcd(n,d)==1,"positive denominator and reduced ratio")
        pairs.append((n,d))
    require(all(abs(v)<LEGACY for pair in pairs for v in pair)==old,"wrong volume wire version")
    return [Q(n,d) for n,d in pairs]
