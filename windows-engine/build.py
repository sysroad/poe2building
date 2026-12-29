"""Build the pinned SimpleGraphic runtime as a child of the Rust window."""
from pathlib import Path
import hashlib
import shutil
import subprocess

root = Path(__file__).resolve().parents[1]
cache = root / 'storage/pob-mac/win'
source = cache / 'SimpleGraphic'
stage = cache / 'runtime'
revision = '6db26bccbcbe6b2d48c72bfc1d21fa93ff29cd88'


def run(*args):
    subprocess.run(args, cwd=source, check=True)


def prepare_windows(folder):
    # Hide before CreateWindowEx. Keep the print hook and explicit error console.
    console = folder / 'sys_console.cpp'
    code = console.read_bytes().replace(b'\r\n', b'\n')
    for before, after in [
        (b'#define SCON_STYLE WS_VISIBLE | WS_OVERLAPPED', b'#define SCON_STYLE WS_OVERLAPPED'),
        (b'shown = true;\n\n\tInstallPrintHook();', b'shown = false;\n\n\tInstallPrintHook();')
    ]:
        if code.count(before) != 1 and code.count(after) != 1:
            raise ValueError('Unexpected SimpleGraphic console source')
        code = code.replace(before, after)
    console.write_bytes(code)

    # RenderInit runs before the Lua bridge can supply the GLFW handle.
    # A saved maximized state also shows a hidden window on Windows.
    # Let the host own visibility, position and size, even on vid_apply.
    video = folder / 'sys_video.cpp'
    code = video.read_text(encoding='utf-8')
    if '// Embedded PoB window' not in code:
        start = code.index('\tif (initialised) {', code.index('vid.pos[1] = wrec.top;'))
        end = code.index('\t\tignoreDpiScale = ShouldIgnoreDpiScale();', start)
        code = code[:start] + '\t// Embedded PoB window\n\tif (!initialised) {\n' + code[end:]
        start = code.index('\t\tglfwSetWindowPos(wnd, vid.pos[0], vid.pos[1]);')
        end = code.index('\t\t// Clear early', start)
        code = code[:start] + '\t\tglfwPollEvents();\n' + code[end:]
        start = code.index('\tif (vis) {', code.index('void sys_video_c::SetVisible(bool vis)'))
        end = code.index('\n}', start)
        code = code[:start] + '\tif (!vis) glfwHideWindow(wnd);' + code[end:]
        code = code.replace('if (initialised) {\n\t\tglfwFocusWindow(wnd);',
                            'if (IsVisible()) {\n\t\tglfwFocusWindow(wnd);')
    if ('glfwWindowHint(GLFW_VISIBLE, GLFW_FALSE)' not in code
            or 'if (IsVisible()) {\n\t\tglfwFocusWindow(wnd);' not in code
            or any(call in code for call in ('glfwShowWindow(', 'glfwMaximizeWindow(', 'glfwRestoreWindow('))):
        raise ValueError('Unexpected SimpleGraphic video source')
    video.write_text(code, encoding='utf-8', newline='\n')


def build():
    source.mkdir(parents=True, exist_ok=True)
    run('git', 'init', '-q')
    run('git', 'config', 'core.autocrlf', 'false')
    run('git', 'fetch', '--depth=1', 'https://github.com/mibesr/PathOfBuilding-SimpleGraphic.git', revision)
    run('git', 'checkout', '--detach', revision)
    run('git', 'submodule', 'update', '--init', '--depth=1', '--jobs=4')

    prepare_windows(source / 'engine/system/win')
    run('cmd.exe', '/c', r'vcpkg\bootstrap-vcpkg.bat', '-disableMetrics')
    run('cmake', '-S', '.', '-B', 'build', '-A', 'x64',
        '-DCMAKE_TOOLCHAIN_FILE=vcpkg/scripts/buildsystems/vcpkg.cmake',
        '-DVCPKG_TARGET_TRIPLET=x64-windows-release')
    run('cmake', '--build', 'build', '--config', 'Release', '--parallel', '4')
    run('cmake', '--install', 'build', '--prefix', stage, '--config', 'Release')
    for name in ['SimpleGraphic', 'lua51', 'libcurl', 'lcurl', 'libGLESv2', 'socket']:
        if not (stage / (name + '.dll')).is_file():
            raise FileNotFoundError(name)
    (stage / 'engine.sha256').write_text(hashlib.sha256(Path(__file__).read_bytes()).hexdigest())
    notices = stage / 'notices'
    notices.mkdir(exist_ok=True)
    shutil.copy(source / 'LICENSE', notices / 'SimpleGraphic.txt')
    for item in (source / 'build/vcpkg_installed/x64-windows-release/share').glob('*/copyright'):
        shutil.copy(item, notices / (item.parent.name + '.txt'))


if __name__ == '__main__':
    build()
