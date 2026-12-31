"""Conservative Android update preflight. Does not install, sign or upload files."""
import argparse
import re
import subprocess
from pathlib import Path


def output(*args):
    return subprocess.check_output(args, text=True)


def inspect(path):
    path = str(path.resolve(strict=True))
    signatures = output("apksigner", "verify", "--print-certs", path)
    hashes = sorted(re.findall(r"^Signer #\d+ certificate SHA-256 digest: ([0-9a-fA-F]{64})$", signatures, re.M))
    package = re.search(r"^package: name='([^']+)' versionCode='(\d+)'", output("aapt", "dump", "badging", path), re.M)
    if not hashes or not package:
        raise ValueError("Missing signer or package metadata")
    return package[1], int(package[2]), hashes


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("installed", type=Path)
parser.add_argument("update", type=Path)
args = parser.parse_args()
try:
    old, new = inspect(args.installed), inspect(args.update)
except (OSError, ValueError, subprocess.CalledProcessError) as error:
    raise SystemExit(f"STOP. APK verification failed. {error}")
print("Original", old)
print("Candidate", new)
if old[0] != new[0] or old[0].endswith(".preview"):
    raise SystemExit("STOP. Package mismatch or preview package.")
if old[2] != new[2]:
    raise SystemExit("STOP. Different signing certificates. Investigate any authorized key rotation separately.")
if new[1] <= old[1]:
    raise SystemExit("STOP. Increase the Android version code above the installed build.")
print("Package, signer and version checks passed. Device migration and live messaging tests still required.")
