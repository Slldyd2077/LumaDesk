"""Exchange only public, single-run test keys. Never extract arbitrary archive entries."""
import hashlib
import io
import json
import os
import pathlib
import subprocess
import time
import zipfile

assert os.environ.get("GITHUB_ACTIONS") == "true"
assert os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted"
base = "repos/" + os.environ["GITHUB_REPOSITORY"] + "/actions/"
run = os.environ["GITHUB_RUN_ID"]
name = os.environ["PEER"]


def api(path):
    return subprocess.check_output(["gh", "api", base + path], timeout=30)


def get_key():
    listing = json.loads(api("runs/" + run + "/artifacts"))
    for item in listing["artifacts"]:
        if item["name"] != name or item["expired"]:
            continue
        assert item["size_in_bytes"] <= 8192
        data = api("artifacts/" + str(item["id"]) + "/zip")
        assert "sha256:" + hashlib.sha256(data).hexdigest() == item["digest"]
        with zipfile.ZipFile(io.BytesIO(data)) as files:
            assert files.namelist() == ["public.json"]
            assert files.getinfo("public.json").file_size <= 1024
            payload = files.read("public.json")
        expected = "/".join([run, os.environ["GITHUB_RUN_ATTEMPT"], os.environ["GITHUB_SHA"]])
        assert json.loads(payload)["run"] == expected
        dest = pathlib.Path("dist/cross/peer")
        dest.mkdir(parents=True, exist_ok=True)
        (dest / "public.json").write_bytes(payload)
        return True
    return False


deadline = time.monotonic() + 980
while time.monotonic() < deadline:
    try:
        if get_key():
            break
    except (subprocess.SubprocessError, zipfile.BadZipFile):
        pass
    time.sleep(5)
else:
    raise RuntimeError("The other disposable runner did not provide its test key in time")
