"""Generated Python runs without network, project access, subprocesses or inherited secrets."""

import json
import resource
import subprocess
import sys
from pathlib import Path


def limits():
    for key, cap in [
        (resource.RLIMIT_CPU, 120),
        (resource.RLIMIT_FSIZE, 16 * 1024**2),
        (resource.RLIMIT_NOFILE, 128),
    ]:
        resource.setrlimit(key, (cap, cap))


def execute(code, folder):
    folder = folder.resolve()
    source = folder / "worker.py"
    source.write_text(code)
    python = Path(sys.executable)
    paths = [Path(sys.prefix), Path(sys.base_prefix), python.resolve().parent, folder]
    read = " ".join("(subpath " + json.dumps(str(p)) + ")" for p in paths)
    profile = f"""(version 1)
    (deny default)
    (allow file-map-executable signal (target self))

    (allow sysctl-read mach-lookup)
    (allow file-read-metadata)
    (allow file-read* {read} (subpath "/System") (subpath "/usr/lib")
      (subpath "/usr/share") (subpath "/dev") (subpath "/private/var/db/dyld")
      (literal "/private/etc/localtime"))
    (allow file-write* (subpath {json.dumps(str(folder))}) (literal "/dev/null"))
    """
    result = subprocess.run(
        [
            python,
            "-IB",
            "-c",
            """
import ctypes, sys, runpy
lib = ctypes.CDLL('/usr/lib/libsandbox.dylib')
if lib.sandbox_init(sys.argv[1].encode(), 0, None):
    raise RuntimeError("Failed to initialize sandbox")
runpy.run_path(sys.argv[2],run_name="__main__")
""",
            profile,
            source,
        ],
        cwd=folder,
        env=dict(
            HOME=str(folder),
            TMPDIR=str(folder),
            OPENBLAS_NUM_THREADS="1",
            VECLIB_MAXIMUM_THREADS="1",
        ),
        preexec_fn=limits,
        stdin=subprocess.DEVNULL,
        timeout=150,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
    )
    return result.returncode, result.stdout.decode(errors="replace")[-2400:]


if __name__ == "__main__":
    import tempfile

    with tempfile.TemporaryDirectory(dir="tmp") as tmp:
        code, log = execute(
            """
import numpy, scipy.optimize, pathlib, socket, subprocess
for test in [lambda:pathlib.Path.home().parent.joinpath('escape').write_text('fail'),
             lambda:pathlib.Path('/etc/passwd').read_text(),
             lambda:socket.create_connection(('127.0.0.1',1234)),lambda:subprocess.run(['/bin/ls'])]:
    try: test()
    except PermissionError: continue
    raise AssertionError("sandbox failed")
print("Sandbox checks passed")
""",
            Path(tmp),
        )
        print(log)
        sys.exit(code)
