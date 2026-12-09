"""Verify recovered v0.2.5 member bytes, not a newly packed ZIP's metadata."""
import hashlib
import pathlib
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent / "package"
EXPECTED = {
    "plugin.json": "8f7174b987136e47bac8df8d32244e97ec3c4762b76d15874bb225c4eff7c37f",
    "mcp.json": "8fbab820369ea79e6a8ea3e731f11d23a1c21bceaf962474170d031ad58a0471",
    "assets/foundry.png": "5982b3036566bee7bfd02c145f5ea1173562ad5faea60b856ae3e4db1064adb2",
    "skills/foundry-operations/SKILL.md": "f3df7964c0595285a4a12bd31385a6bd9c435fca773bea587cd17da931ddeb00",
}

def verify(names, read):
    if len(names) != len(EXPECTED) or set(names) != set(EXPECTED):
        raise SystemExit("Package member set differs from submitted archive")
    for name, expected in EXPECTED.items():
        actual = hashlib.sha256(read(name)).hexdigest()
        if actual != expected:
            raise SystemExit(f"Byte mismatch: {name}")
        print(f"PASS {name}: {actual}")

verify([p.relative_to(ROOT).as_posix() for p in ROOT.rglob("*") if p.is_file()],
       lambda name: (ROOT / name).read_bytes())
if len(sys.argv) > 1:
    with zipfile.ZipFile(sys.argv[1]) as archive:
        if archive.testzip() is not None:
            raise SystemExit("ZIP CRC failure")
        verify(archive.namelist(), archive.read)
print("Foundry v0.2.5: exact four-member reconciliation PASS")
