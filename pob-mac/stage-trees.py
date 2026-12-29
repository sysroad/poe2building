"""Package 1.0 and pin the optional trees to exactly the same upstream revision."""
import hashlib
from pathlib import Path
import re
import subprocess
import sys
import tarfile

REVISION = 'e149e23ace8f0af29a50b385d0703c28b3b74701'
LATEST = '1_0'
LEGACY = {'0_1', '0_2', '0_3', '0_4', '0_5'}


def stage(repo, src, mac):
    # Read committed bytes, independent of local changes and checkout line endings.
    target = src / 'TreeData' / LATEST
    target.mkdir(parents=True)
    index = []
    cleanup = []
    trees = set()
    with subprocess.Popen(['git', 'archive', '--format=tar', REVISION, 'src/TreeData'],
                          cwd=repo, stdout=subprocess.PIPE) as proc:
        with tarfile.open(fileobj=proc.stdout, mode='r|') as archive:
            for entry in archive:
                if entry.isdir():
                    continue
                match = re.fullmatch(r'src/TreeData/(\w+)/([a-zA-Z0-9_.-]+)', entry.name)
                if not match or not entry.isfile():
                    raise ValueError(entry.name)
                version, name = match.groups()
                data = archive.extractfile(entry).read()
                digest = hashlib.sha256(data).hexdigest()
                cleanup.append(f'{digest} TreeData/{version}/{name}\n')
                if version == 'legion':
                    continue
                if name == 'tree.lua':
                    trees.add(version)
                if version == LATEST:
                    (target / name).write_bytes(data)
                elif version in LEGACY:
                    # tree.json is the export source. The engine loads tree.lua.
                    if name != 'tree.json':
                        index.append(f'{version} {name} {len(data)} {digest}\n')
                else:
                    raise ValueError('Unexpected tree '+version)
        proc.stdout.read()
        if proc.wait():
            raise RuntimeError('Could not read pinned TreeData from git')
    if trees != LEGACY | {LATEST}:
        raise ValueError('Missing tree data')
    (src / 'i18n/tree-index.txt').write_bytes((REVISION+'\n'+''.join(index)).encode('ascii'))
    if mac:
        # The old launcher copied the entire runtime. Identify only exact matches
        # for one-time cleanup, without enumerating any user files at runtime.
        for item in sorted(src.rglob('*')):
            path = item.relative_to(src)
            if path.parts[0] == 'TreeData' or not item.is_file() or item.suffix in {'.xml', '.cfg'}:
                continue
            cleanup.append(hashlib.sha256(item.read_bytes()).hexdigest()+' '+path.as_posix()+'\n')
        (src.parent / 'legacy-assets.txt').write_text(''.join(cleanup), encoding='utf-8')


if __name__ == '__main__':
    stage(Path(sys.argv[1]), Path(sys.argv[2]), '--mac' in sys.argv)
