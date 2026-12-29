"""Replace verified desktop packages while keeping the published guide DB."""
from pathlib import Path
import hashlib
import json
import os
import shutil
import subprocess
import tempfile

TAG = "v0.0.1"
DB = "PoE2-Guide.sqlite"
FEED = "updates.json"
SUMS = "SHA256SUMS"
PACKAGES = ("PoE2-Builds-0.0.1-arm64.dmg", "PoE2-Builds-0.0.1-win-x64.zip")
MAC, WINDOWS = PACKAGES
WINDOWS_ONLY = os.environ.get("WINDOWS_ONLY") == "true"
ORDER = (WINDOWS, SUMS, FEED) if WINDOWS_ONLY else (*PACKAGES, SUMS, FEED)


def gh(*args):
    return subprocess.check_output(["gh", *args], text=True)


def api(endpoint, *args):
    result = gh("api", "repos/" + os.environ["GITHUB_REPOSITORY"] + "/" + endpoint, *args)
    return json.loads(result) if result else None


def fingerprint(path):
    with path.open("rb") as f:
        return (path.stat().st_size, "sha256:" + hashlib.file_digest(f, "sha256").hexdigest())


def verify(asset, path):
    if asset["state"] != "uploaded" or (asset["size"], asset["digest"]) != fingerprint(path):
        raise ValueError("Unexpected remote file: " + asset["name"])


def rename(asset, name):
    result = api(f"releases/assets/{asset['id']}", "-X", "PATCH", "-f", "name=" + name)
    if result["name"] != name:
        raise RuntimeError("Unexpected asset name")


def delete(asset):
    api(f"releases/assets/{asset['id']}", "-X", "DELETE")


def replace(uploads, temp):
    release = api("releases/tags/" + TAG)
    if release["draft"] or release["prerelease"] or release.get("immutable"):
        raise ValueError("Expected a mutable, published release")
    endpoint = f"releases/{release['id']}"
    old = {a["name"]: a for a in release["assets"]}
    if set(old) != set(PACKAGES) | {SUMS, FEED, DB}:
        raise ValueError("Unexpected release contents")
    # SQLite build timestamps can differ even when the guide entries match.
    # Reuse the exact published DB and checksum in the new feed.
    gh("release", "download", TAG, "-D", temp, "-p", FEED, "-p", DB)
    for name in (DB, FEED):
        verify(old[name], temp / name)
    feed = json.loads((uploads / FEED).read_text())
    original = json.loads((temp / FEED).read_text())
    for key in ("format", "appVersion", "database", "patches"):
        if feed[key] != original[key]:
            raise ValueError("App-only replacement cannot change " + key)
    if WINDOWS_ONLY:
        verify(old[MAC], uploads / MAC)
        if feed["app"] != original["app"] or feed["full"] != original["full"]:
            raise ValueError("Windows-only replacement cannot change Mac or guide files")
    if feed["app"]["size"] >= 170_000_000 or feed["windows"]["size"] >= 160_000_000:
        raise ValueError("Expected lightweight desktop packages")
    shutil.copyfile(temp / DB, uploads / DB)
    feed["full"] = original["full"]
    (uploads / FEED).write_text(json.dumps(feed, indent=2) + "\n")
    subprocess.run(["node", "release/prepare.mjs", uploads], check=True)
    subprocess.run(["sha256sum", "-c", SUMS], cwd=uploads, check=True)
    if api("git/ref/heads/main")["object"]["sha"] != os.environ["GITHUB_SHA"]:
        raise RuntimeError("main advanced during release preparation")

    prefix = "next-" + os.environ["GITHUB_RUN_ID"] + "-"
    pending = [temp / (prefix + name) for name in ORDER]
    for name, path in zip(ORDER, pending):
        shutil.copyfile(uploads / name, path)
    backup = "previous-" + os.environ["GITHUB_RUN_ID"] + "-"
    try:
        gh("release", "upload", TAG, *pending)
        staged = {a["name"]: a for a in api(endpoint)["assets"]}
        for name in ORDER:
            verify(staged[prefix + name], uploads / name)
            if staged[name]["id"] != old[name]["id"]:
                raise RuntimeError("Release changed during upload")
        if api("git/ref/heads/main")["object"]["sha"] != os.environ["GITHUB_SHA"]:
            raise RuntimeError("main advanced during upload")
        for name in ORDER:
            rename(old[name], backup + name)
            rename(staged[prefix + name], name)
        gh("release", "edit", TAG, "--notes-file", "release/0.0.1.md")
        current = {a["name"]: a for a in api(endpoint)["assets"]}
        for name in set(old) - set(ORDER):
            if current[name]["id"] != old[name]["id"]:
                raise RuntimeError("Unrelated release asset changed")
        for name in old:
            verify(current[name], uploads / name)
    except Exception:
        # Resolve by ID again in case a request succeeded but its response was lost.
        current = {a["name"]: a for a in api(endpoint)["assets"]}
        for name in reversed(ORDER):
            if backup + name in current and current[backup + name]["id"] == old[name]["id"]:
                if name in current:
                    rename(current[name], prefix + name)
                rename(old[name], name)
        for asset in api(endpoint)["assets"]:
            if asset["name"] in {p.name for p in pending}:
                delete(asset)
        api(endpoint, "-X", "PATCH", "-f", "body=" + release["body"])
        raise
    for name in ORDER:
        delete(old[name])
    final = api(endpoint)
    if {a["name"] for a in final["assets"]} != set(old):
        raise RuntimeError("Unexpected assets after swap")
    for asset in final["assets"]:
        verify(asset, uploads / asset["name"])
        print(asset["name"], asset["size"], asset["digest"])
    print(final["html_url"])


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        replace(Path("uploads"), Path(tmp))
