"""Run only the QA app with a fresh HOME, never the user's actual build directory."""
from pathlib import Path
import os,sys,subprocess,tempfile,json,shutil
base=Path(__file__).resolve().parents[2]/'storage/pob-mac'
exe=base/'qa/Path of Building - PoE2 KR.app/Contents/MacOS/Path of Building - PoE2 KR'
home=Path(tempfile.mkdtemp(prefix='gui-',dir=base))
(home/'Library').mkdir()
import base64,zlib
xml=Path(__file__).with_name("roundtrip.xml").read_bytes()
profile=home/'Library/Application Support/PathOfBuilding-i18n-PoE2-KR'
if '--legacy' in sys.argv:
    # Exercise the real subscript thread offline, with a previous installation.
    xml=xml.replace(b'treeVersion="1_0"',b'treeVersion="0_1"')
    old=base/'PathOfBuilding-i18n/PathOfBuilding-PoE2/src/TreeData/0_1'
    shutil.copytree(old,profile/'TreeCache/0_1')
    previous=profile/'src/TreeData/0_1'
    previous.mkdir(parents=True)
    (profile/'.bundle_version').write_text('0.28.0-0.0.1-'+'a'*64)
    shutil.copy(old/'tree.lua',previous)
    (previous/'tree.json').write_text('custom')
    (profile/'src/mybuild.xml').write_bytes(xml)
    (profile/'src/Data').symlink_to(profile/'TreeCache',target_is_directory=True)
code=base64.urlsafe_b64encode(zlib.compress(xml)).decode()
script=home/'webkit.js'
js=Path(__file__).with_name('webkit.js').read_text()
script.write_text('window.qaCode='+json.dumps(code)+';\n'+js)
print(home,flush=True)
log=base/'qa.log'
with log.open('w') as out:
    app=subprocess.Popen([exe],env=dict(os.environ,HOME=str(home),GUIDE_TEST_JS=str(script),NSUnbufferedIO='YES'),stdout=out,stderr=subprocess.STDOUT)
    try:
        import time
        for _ in range(600):
            if app.poll() is not None:break
            state=log.read_text(errors='replace')
            if 'WK TEST PASS source attribution' in state or 'preparation failed:' in state or 'TEST REJECT' in state:
                break
            time.sleep(0.2)
        app.wait(timeout=0.3)
    except subprocess.TimeoutExpired:
        app.terminate()
        app.wait(8)
installed=home/'Library/Application Support/PathOfBuilding-i18n-PoE2-KR/PoE2-Guide.sqlite'
assert installed.read_bytes()==(base/'dist/PoE2-Guide.sqlite').read_bytes()
print('PASS automatic first launch guide installation')
recycled=profile/'QA Trash'
assert len(list(recycled.glob('*/*.xml')))==2 and len(list(recycled.glob('*/*.pobinfo')))==1
assert not list((profile/'Builds').rglob('*.pobinfo'))
print('PASS XML and companion moved together in disposable profile')
if '--legacy' in sys.argv:
    assert not (previous/'tree.lua').exists() and (previous/'tree.json').read_text()=='custom'
    assert (profile/'src/mybuild.xml').read_bytes()==xml and (profile/'src/Data').is_symlink()
    assert not (profile/'src/Launch.lua').exists()
    saved=list(recycled.glob('*/*.xml'))
    assert any(b'treeVersion="0_1"' in f.read_bytes() and b'level="81"' in f.read_bytes() for f in saved)
    print('PASS legacy runtime cleanup, custom files preserved and 0.1 tree saved')
else:
    assert not (profile/'src').exists() and not (profile/'TreeCache').exists()
    print('PASS no writable runtime copy or tree cache on fresh 1.0 launch')
subprocess.run(['codesign','--verify','--deep','--strict',exe.parents[2]],check=True)
lines=[s for s in log.read_text(errors='replace').splitlines() if 'WK TEST' in s or 'error' in s.lower()]
print('\n'.join(lines)[-3100:])
sys.exit(0 if sum('WK TEST PASS' in s for s in lines)>=19 and not any('TEST REJECT' in s or 'TEST ERROR' in s or 'SCRIPT ERROR' in s for s in lines) else 1)
