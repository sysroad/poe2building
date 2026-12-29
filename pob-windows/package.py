"""Build the portable x64 application from immutable sources in a clean staging tree."""
from pathlib import Path
import hashlib, json, os, shutil, subprocess, sys, tempfile, zipfile

root = Path(__file__).resolve().parents[1]
os.chdir(root)
mac, win = root/'pob-mac', root/'pob-windows'
base = root/'storage/pob-mac'
cache = base/'win'
cache.mkdir(parents=True, exist_ok=True)
output = base/'dist'
output.mkdir(exist_ok=True)
version = json.loads((root/'package.json').read_text())['version']


def run(*args, cwd=root):
    subprocess.run(args, cwd=cwd, check=True)


def download(path, url, digest):
    if not path.exists():
        run('curl', '-fsSL', '--retry', '3', url, '-o', path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError('Unexpected file hash for '+path.name)
    return path


def checkout(repo, tag, sha, folder, patch):
    if not folder.exists():
        run('git','clone','--depth','1','--branch',tag,'-c','core.autocrlf=false',
            'https://github.com/'+repo+'.git',folder)
    if subprocess.check_output(['git','rev-parse','HEAD'],cwd=folder,text=True).strip()!=sha:
        raise ValueError(repo+' revision mismatch')
    target = work/folder.name
    target.mkdir()
    snapshot=work/(folder.name+'.zip')
    run('git','archive','--format=zip','-0','-o',snapshot,'HEAD',cwd=folder)
    with zipfile.ZipFile(snapshot) as z:
        z.extractall(target)
    run('git','init','-q',cwd=target)
    run('git','-c','core.autocrlf=false','apply',mac/patch,cwd=target)
    return target


def extract(archive, dest, include):
    with zipfile.ZipFile(archive) as z:
        for f in z.namelist():
            if include(f):
                z.extract(f,dest)


def licenses(dest):
    shutil.copytree(root/'notices',dest)
    shutil.copy(root/'LICENSE',dest/'PoE2Builds.txt')
    shutil.copy(root/'guide-data/assets/fonts/OFL.txt',dest/'Pretendard.txt')
    assets=json.loads((win/'obj/project.assets.json').read_bytes())
    packages=list(assets['libraries'].values())
    for framework in assets['project']['frameworks'].values():
        for dep in framework.get('downloadDependencies',[]):
            packages.append({'type':'package','path':dep['name'].lower()+'/'+dep['version'][1:].split(',')[0]})
    for package in packages:
        if package.get('type')!='package':continue
        for basepath in assets['packageFolders']:
            directory=Path(basepath)/package['path']
            if not directory.is_dir():continue
            for f in directory.iterdir():
                if f.is_file() and f.stem.lower() in ('license','notice','third-party-notices','thirdpartynotices'):
                    shutil.copy(f,dest/(directory.parent.name+'-'+f.stem+'.txt'))


def build():
    upstream = download(cache/'upstream.zip',
        'https://github.com/mibesr/PathOfBuilding-i18n/releases/download/pob-v0.2.2/PathOfBuilding-i18n-Win-PoE2-0.25.0-x64.zip',
        '43ff9219beb5aa5c81cbc1c47ca002fc08be7641f1f5f102023667980bcf3958')
    data = download(base/'data30.zip',
        'https://github.com/Hsiung-Shao/PobTools-zh/releases/download/data-30/PobTools-DataV2-30.zip',
        '7e1d94df79dd5195a12e5ed496e50c920abf049b911d9be81ba0862464612e3d')
    # The pinned Windows archive contains an HTML error page in place of the CA file.
    cert = download(cache/'cacert.pem','https://curl.se/ca/cacert-2025-12-02.pem',
        'f1407d974c5ed87d544bd931a278232e13925177e239fca370619aba63c757b4')
    source=base/'PathOfBuilding-i18n'
    i18n=checkout('mibesr/PathOfBuilding-i18n','pob-v0.2.2',
        '1342ad2a2c0d7002061329cffb6e45440ce55c3b',source,'i18n-mac.patch')
    # Keep the Windows clone separate from any macOS submodule checkout.
    engine=source/'PathOfBuilding-PoE2'
    if not (engine/'.git').exists():engine=cache/'PathOfBuilding-PoE2'
    pob=checkout('PathOfBuildingCommunity/PathOfBuilding-PoE2','v0.28.0',
        'e149e23ace8f0af29a50b385d0703c28b3b74701',engine,'poe2.patch')
    app=work/'app'
    extra=[] if os.name=='nt' else ['--source',str(cache/'packages'),'-p:NuGetAudit=false']
    run('dotnet','publish',win/'PoE2Builds.csproj','-c','Release','-r','win-x64',
        '--self-contained','true','--disable-build-servers','-o',app,*extra)
    extract(upstream,app,lambda f:('/' not in f and f.endswith('.dll')) or f.startswith('SimpleGraphic/Fonts/'))
    extract(data,app,lambda f:f.startswith('Data/poe2/ko-KR/') and f.endswith('.json'))
    shutil.copy(cert,app)
    shutil.copytree(pob/'runtime/lua',app/'lua')
    src=app/'src'
    shutil.copytree(pob/'src',src,ignore=shutil.ignore_patterns('TreeData'))
    for name in ['LICENSE.md','changelog.txt','help.txt']:
        shutil.copy(pob/name,src)
    manifest=(pob/'manifest.xml').read_text(encoding='utf-8')
    spec='<Version number="0.28.0" />'
    if spec not in manifest:raise ValueError('Unexpected version')
    (src/'manifest.xml').write_text(manifest.replace(spec,'<Version number="0.28.0" branch="master" platform="win32" />'),encoding='utf-8')
    (src/'installed.cfg').touch()
    shutil.copytree(i18n/'i18n',src/'i18n')
    shutil.copy(i18n/'entry.lua',src)
    shutil.copy(win/'entry-windows.lua',src)
    for name in ['guide.lua','character.lua','editor.lua','treecache.lua','treeworker.lua']:
        shutil.copy(mac/'guide'/name,src/'i18n')
    run(sys.executable,mac/'stage-trees.py',engine,src)
    run('node',mac/'pack-ui.mjs',app/'Guide')
    licenses(app/'notices')
    for name in ['PoE2Builds.exe','SimpleGraphic.dll','lua51.dll','Guide/library.html','WebView2Loader.dll',
                 'Data/poe2/ko-KR/meta.json','src/Launch.lua','e_sqlite3.dll','src/i18n/guide.lua']:
        if not (app/name).is_file():raise FileNotFoundError(name)
    archive=output/f'PoE2-Builds-{version}-win-x64.zip'
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for f in sorted(app.rglob('*')):
            if not f.is_file():continue
            name=f.relative_to(app).as_posix()
            if f.name in ('Settings.xml','starters.json','.env','.DS_Store') or f.suffix in ('.sqlite','.pobinfo','.pdb','.log'):
                raise ValueError('Unexpected package resource '+name)
            z.write(f,name)
    print('Packaged',archive,archive.stat().st_size,flush=True)
    if os.name=='nt':
        test=work/'verify'
        run('node',mac/'pack-db.mjs','--out',test,'--version','2026.12.29.1')
        shutil.copy(mac/'tests/roundtrip.xml',test)
        try:
            subprocess.run([app/'PoE2Builds.exe','--verify',test],cwd=app,check=True,timeout=180)
        except Exception:
            for error in app.glob('*-failure.txt'):
                print(error.read_text(encoding='utf-8'))
            raise
        print('PASS x64 runtime, library, automatic DB install, editor window, character screen and campaign')


if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=cache) as tmp:
        work=Path(tmp)
        build()
