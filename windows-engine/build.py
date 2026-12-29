"""Build the pinned SimpleGraphic runtime as a child of the Rust window."""
from pathlib import Path
import hashlib
import shutil
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
cache = root / 'storage/pob-mac/win'
source = cache / 'SimpleGraphic'
stage = cache / 'runtime'
revision = '6db26bccbcbe6b2d48c72bfc1d21fa93ff29cd88'


def run(*args):
    subprocess.run(args, cwd=source, check=True)


patches = [root / 'pob-mac/desktop.patch', root / 'windows-engine/embedded.patch']


def engine_digest():
    return hashlib.sha256(Path(__file__).read_bytes() + b''.join(p.read_bytes() for p in patches)).hexdigest()


def prepare_windows():
    # Rebuild the generated files from the pinned commit even if the local build
    # cache holds an earlier patch. Never touch the separate Mac checkout.
    with tempfile.TemporaryDirectory(dir=cache) as directory:
        work = Path(directory)
        subprocess.run(['git', 'init', '-q'], cwd=work, check=True)
        files = []
        for patch in patches:
            for line in patch.read_bytes().splitlines():
                if not line.startswith(b'--- a/'):
                    continue
                name = line[6:].decode()
                path = work / name
                files.append(path)
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(subprocess.check_output(['git', 'show', revision + ':' + name], cwd=source))
            subprocess.run(['git', '-c', 'core.autocrlf=false', 'apply', '--whitespace=nowarn', patch],
                           check=True, cwd=work)
        for path in files:
            target = source / path.relative_to(work)
            if path.read_bytes() != target.read_bytes():
                shutil.copyfile(path, target)


def build():
    source.mkdir(parents=True, exist_ok=True)
    run('git', 'init', '-q')
    run('git', 'config', 'core.autocrlf', 'false')
    run('git', 'fetch', '--depth=1', 'https://github.com/mibesr/PathOfBuilding-SimpleGraphic.git', revision)
    run('git', 'checkout', '--detach', revision)
    run('git', 'submodule', 'update', '--init', '--depth=1', '--jobs=4')

    prepare_windows()
    run('cmd.exe', '/c', r'vcpkg\bootstrap-vcpkg.bat', '-disableMetrics')
    run('cmake', '-S', '.', '-B', 'build', '-A', 'x64',
        '-DCMAKE_TOOLCHAIN_FILE=vcpkg/scripts/buildsystems/vcpkg.cmake',
        '-DVCPKG_TARGET_TRIPLET=x64-windows-release')
    run('cmake', '--build', 'build', '--config', 'Release', '--parallel', '4')
    run('cmake', '--install', 'build', '--prefix', stage, '--config', 'Release')
    for name in ['SimpleGraphic', 'lua51', 'libcurl', 'lcurl', 'libGLESv2', 'socket']:
        if not (stage / (name + '.dll')).is_file():
            raise FileNotFoundError(name)
    (stage / 'engine.sha256').write_text(engine_digest())
    notices = stage / 'notices'
    notices.mkdir(exist_ok=True)
    shutil.copy(source / 'LICENSE', notices / 'SimpleGraphic.txt')
    for item in (source / 'build/vcpkg_installed/x64-windows-release/share').glob('*/copyright'):
        shutil.copy(item, notices / (item.parent.name + '.txt'))


if __name__ == '__main__':
    build()
