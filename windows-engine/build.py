"""Build the pinned SimpleGraphic runtime with a hidden startup console."""
from pathlib import Path
import shutil
import subprocess

root = Path(__file__).resolve().parents[1]
cache = root / 'storage/pob-mac/win'
source = cache / 'SimpleGraphic'
stage = cache / 'runtime'
revision = '6db26bccbcbe6b2d48c72bfc1d21fa93ff29cd88'


def run(*args):
    subprocess.run(args, cwd=source, check=True)


def build():
    source.mkdir(parents=True, exist_ok=True)
    run('git', 'init', '-q')
    run('git', 'config', 'core.autocrlf', 'false')
    run('git', 'fetch', '--depth=1', 'https://github.com/mibesr/PathOfBuilding-SimpleGraphic.git', revision)
    run('git', 'checkout', '--detach', revision)
    run('git', 'submodule', 'update', '--init', '--depth=1', '--jobs=4')

    # Hide before CreateWindowEx. Keep the print hook and explicit error console.
    console = source / 'engine/system/win/sys_console.cpp'
    code = console.read_bytes().replace(b'\r\n', b'\n')
    for before, after in [
        (b'#define SCON_STYLE WS_VISIBLE | WS_OVERLAPPED', b'#define SCON_STYLE WS_OVERLAPPED'),
        (b'shown = true;\n\n\tInstallPrintHook();', b'shown = false;\n\n\tInstallPrintHook();')
    ]:
        if code.count(before) != 1 and code.count(after) != 1:
            raise ValueError('Unexpected SimpleGraphic console source')
        code = code.replace(before, after)
    console.write_bytes(code)
    run('cmd.exe', '/c', r'vcpkg\bootstrap-vcpkg.bat', '-disableMetrics')
    run('cmake', '-S', '.', '-B', 'build', '-A', 'x64',
        '-DCMAKE_TOOLCHAIN_FILE=vcpkg/scripts/buildsystems/vcpkg.cmake',
        '-DVCPKG_TARGET_TRIPLET=x64-windows-release')
    run('cmake', '--build', 'build', '--config', 'Release', '--parallel', '4')
    run('cmake', '--install', 'build', '--prefix', stage, '--config', 'Release')
    for name in ['SimpleGraphic', 'lua51', 'libcurl', 'lcurl', 'libGLESv2', 'socket']:
        if not (stage / (name + '.dll')).is_file():
            raise FileNotFoundError(name)
    notices = stage / 'notices'
    notices.mkdir(exist_ok=True)
    shutil.copy(source / 'LICENSE', notices / 'SimpleGraphic.txt')
    for item in (source / 'build/vcpkg_installed/x64-windows-release/share').glob('*/copyright'):
        shutil.copy(item, notices / (item.parent.name + '.txt'))


if __name__ == '__main__':
    build()
