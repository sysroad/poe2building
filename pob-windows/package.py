"""Build the portable x64 application from immutable sources in a clean staging tree."""
from pathlib import Path
import hashlib, json, os, runpy, shutil, subprocess, sys, tempfile, zipfile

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


def licenses(dest, metadata):
    shutil.copytree(root/'notices',dest)
    shutil.copy(root/'LICENSE',dest/'PoE2Builds.txt')
    shutil.copy(root/'guide-data/assets/fonts/OFL.txt',dest/'Pretendard.txt')
    shutil.copytree(win/'notices',dest,dirs_exist_ok=True)
    shutil.copytree(cache/'runtime/notices',dest/'native')
    index=[]
    for dep in metadata['packages']:
        if dep['source'] is None:
            if dep['name']!='poe2builds' or dep['version']!=version:
                raise ValueError('App version mismatch')
            continue
        key=dep['name']+'-'+dep['version']
        index.append(' '.join([key,dep['license'] or '',dep['repository'] or '']))
        for f in Path(dep['manifest_path']).parent.iterdir():
            if f.is_file() and f.name.upper().startswith(('LICENSE','LICENCE','NOTICE','COPYING','COPYRIGHT')):
                folder=dest/'rust'/key
                folder.mkdir(parents=True,exist_ok=True)
                shutil.copy(f,folder)
    (dest/'Rust-dependencies.txt').write_text('\n'.join(sorted(index))+'\n',encoding='utf-8')


def build():
    triple='x86_64-pc-windows-msvc'
    builder=root/'windows-engine/build.py'
    stamp=cache/'runtime/engine.sha256'
    if (not (cache/'runtime/SimpleGraphic.dll').is_file() or not stamp.is_file()
            or stamp.read_text()!=runpy.run_path(str(builder))['engine_digest']()):
        run(sys.executable,builder)
    run('cargo','build','--locked','--release','--target',triple,cwd=win)
    metadata=json.loads(subprocess.check_output(['cargo','metadata','--format-version','1',
                        '--locked','--filter-platform',triple],cwd=win))
    data = download(base/'data30.zip',
        'https://github.com/Hsiung-Shao/PobTools-zh/releases/download/data-30/PobTools-DataV2-30.zip',
        '7e1d94df79dd5195a12e5ed496e50c920abf049b911d9be81ba0862464612e3d')
    source=base/'PathOfBuilding-i18n'
    i18n=checkout('mibesr/PathOfBuilding-i18n','pob-v0.2.2',
        '1342ad2a2c0d7002061329cffb6e45440ce55c3b',source,'i18n-mac.patch')
    # Keep the Windows clone separate from any macOS submodule checkout.
    engine=source/'PathOfBuilding-PoE2'
    if not (engine/'.git').exists():engine=cache/'PathOfBuilding-PoE2'
    pob=checkout('PathOfBuildingCommunity/PathOfBuilding-PoE2','v0.28.0',
        'e149e23ace8f0af29a50b385d0703c28b3b74701',engine,'poe2.patch')
    app=work/'app'
    app.mkdir()
    exe=Path(metadata['target_directory'])/triple/'release/PoE2Builds.exe'
    shutil.copy(exe,app)
    for f in (cache/'runtime').glob('*.dll'):
        shutil.copy(f,app)
    shutil.copytree(pob/'runtime/SimpleGraphic/Fonts',app/'SimpleGraphic/Fonts')
    extract(data,app,lambda f:f.startswith('Data/poe2/ko-KR/') and f.endswith('.json'))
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
    licenses(app/'notices',metadata)
    for name in ['PoE2Builds.exe','SimpleGraphic.dll','lua51.dll','Guide/library.html','Guide/character.html',
                 'Data/poe2/ko-KR/meta.json','src/Launch.lua','lcurl.dll','src/i18n/guide.lua']:
        if not (app/name).is_file():raise FileNotFoundError(name)
    archive=output/f'PoE2-Builds-{version}-win-x64.zip'
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for f in sorted(app.rglob('*')):
            if not f.is_file():continue
            name=f.relative_to(app).as_posix()
            if f.name in ('Settings.xml','windows-qa.lua','coreclr.dll','hostfxr.dll','clrjit.dll','starters.json','.env','.DS_Store') or f.suffix in ('.sqlite','.pobinfo','.pdb','.log','.cs','.csproj'):
                raise ValueError('Unexpected package resource '+name)
            z.write(f,name)
    size=archive.stat().st_size
    print('Packaged',archive,size,'bytes. Rust executable',exe.stat().st_size,flush=True)
    if size>=160_000_000:
        raise ValueError('Windows package size regression')
    if os.name=='nt':
        test=work/'verify'
        run('node',mac/'pack-db.mjs','--out',test,'--version','2026.12.29.1')
        run('node',mac/'tests/patch.mjs',test/'patch',test/'PoE2-Guide.sqlite')
        os.environ['POB_TEST_DB']=str(test/'patch')
        run('cargo','test','--locked','--release','--target',triple,cwd=win)
        try:
            run(sys.executable,win/'tests/verify.py',app,test)
        except Exception:
            for error in app.glob('*-failure.txt'):
                print(error.read_text(encoding='utf-8'))
            raise
        print('PASS x64 runtime, paired trash and rollback, automatic DB install, embedded editor, no console or standalone editor flash, no unexpected minimize, responsive recycle, browser callback, Schannel, direct draft and saved character with gear and skills, logout and campaign')


if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=cache) as tmp:
        work=Path(tmp)
        build()
