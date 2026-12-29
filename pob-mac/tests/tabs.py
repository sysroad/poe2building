"""Measure warm WebKit tab changes in the disposable --test app, without account data."""
import os
from pathlib import Path
from statistics import median
import shutil
import subprocess
import tempfile
import threading

base = Path(__file__).resolve().parents[2] / 'storage/pob-mac'
exe = base / 'qa/Path of Building - PoE2 KR.app/Contents/MacOS/Path of Building - PoE2 KR'
with tempfile.TemporaryDirectory(prefix='tabs-', dir=base) as temp:
    home = Path(temp)
    profile = home / 'Library/Application Support/PathOfBuilding-i18n-PoE2-KR'
    profile.mkdir(parents=True)
    shutil.copyfile(base / 'dist/PoE2-Guide.sqlite', profile / 'PoE2-Guide.sqlite')
    script = home / 'tabs.js'
    script.write_text("""
const next = {'/library.html':'guide', '/':'character', '/character.html':'library'}[location.pathname];
const send = (action,text) => window.webkit.messageHandlers.guide.postMessage({action,text});
let active=false, first=true, activated;
function ready(){
    if(!active || document.hidden || document.readyState!=='complete'
        || (next==='library'&&!document.querySelector('main[data-phase=account]'))
        || (next==='character'&&!document.querySelector('main > :not(.loading)')))
        return requestAnimationFrame(ready);
    // Wait for the now-visible page to have a rendering opportunity.
    requestAnimationFrame(()=>{
        send('test', 'PAINT '+location.pathname+' '+activated+' '+Date.now());
        setTimeout(()=>{
            active=false;
            send('test', 'SWITCH '+next+' '+Date.now());
            send(next);
        },first && next==='guide' ? 6000 : 220);
        first=false;
    });
}
Object.defineProperty(window,'qaActive',{set(value){
    if(value && !active){active=true;activated=Date.now();requestAnimationFrame(ready);}
}});
""")
    app = subprocess.Popen([exe], env=dict(os.environ, HOME=temp, GUIDE_TEST_JS=str(script),
        NSUnbufferedIO='YES'), stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    timer = threading.Timer(70, app.terminate)
    timer.start()
    samples = []
    start = None
    try:
        for raw in app.stdout:
            line = raw.decode(errors='replace').strip()
            if line.startswith('WK TEST SWITCH '):
                dest, start = line.split()[-2:]
            elif line.startswith('WK TEST PAINT ') and start:
                elapsed = int(line.split()[-1])-int(start)
                print(dest, elapsed, 'ms, activation', int(line.split()[-2])-int(start), 'ms', flush=True)
                samples.append(elapsed)
                start = None
                if len(samples)==21:
                    break
    finally:
        timer.cancel()
        app.terminate()
        app.wait(8)
    assert len(samples)==21, 'Could not complete all switches'
    warm = sorted(samples[3:])
    print('18 warm switches, median', median(warm), 'ms, max', warm[-1], 'ms')
