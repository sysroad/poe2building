"""Run only the QA app with a fresh HOME, never the user's actual build directory."""
from pathlib import Path
import os,sys,subprocess,tempfile,json
base=Path(__file__).resolve().parents[2]/'storage/pob-mac'
exe=base/'qa/Path of Building - PoE2 KR.app/Contents/MacOS/Path of Building - PoE2 KR'
home=Path(tempfile.mkdtemp(prefix='gui-',dir=base))
(home/'Library').mkdir()
import base64,zlib
xml=Path(__file__).with_name("roundtrip.xml").read_bytes()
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
            if 'WK TEST PASS source attribution' in log.read_text(errors='replace'):
                break
            time.sleep(0.2)
        app.wait(timeout=0.3)
    except subprocess.TimeoutExpired:
        app.terminate()
        app.wait(8)
installed=home/'Library/Application Support/PathOfBuilding-i18n-PoE2-KR/PoE2-Guide.sqlite'
assert installed.read_bytes()==(base/'dist/PoE2-Guide.sqlite').read_bytes()
print('PASS automatic first launch guide installation')
lines=[s for s in log.read_text(errors='replace').splitlines() if 'WK TEST' in s or 'error' in s.lower()]
print('\n'.join(lines)[-3100:])
sys.exit(0 if sum('WK TEST PASS' in s for s in lines)>=19 and not any('TEST REJECT' in s or 'TEST ERROR' in s or 'SCRIPT ERROR' in s for s in lines) else 1)
