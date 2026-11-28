# Browser provera pona?anja aplikacije. Putanju do Chromium-a prilagoditi lokalnom okru?enju; la?ni WebGL ne potvr?uje stvarni GPU prikaz.
"""Browser smoke for zero snap, neutral selected-node overlay, and amplifier-independent metric output."""
from pathlib import Path
from playwright.sync_api import sync_playwright
HTML=Path(__file__).resolve().parents[1].joinpath('demo-standalone.html').read_text(encoding='utf8')
FAKE='''() => {const old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(t==='webgl2')return new Proxy({}, {get(_o,p){if(p==='getShaderParameter'||p==='getProgramParameter')return ()=>true;if(p==='getShaderInfoLog'||p==='getProgramInfoLog')return ()=>'';if(p==='getAttribLocation')return (_p,n)=>n==='aPosition'?0:1;if(p==='getUniformLocation')return ()=>({});if(['createShader','createProgram','createBuffer'].includes(p))return ()=>({});if(p==='getError')return ()=>0;return ()=>{};}});return old.call(this,t,...a);}}'''
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1536,'height':900},device_scale_factor=1)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.evaluate(FAKE);page.set_content(HTML,wait_until='load')
 page.wait_for_function('Boolean(window.app && app.glView)')
 page.locator('#btn2d').click()
 page.evaluate("""() => { app.settings.dimX=1e6;app.settings.dimY=1e6;app.settings.dimZ=1e6;app.settings.worldScale=5000;app.settings.lines=16;for(const v of Object.values(app.views))v.fit();app.setSnap2D(true);app.invalidate(); }""")
 assert page.evaluate("""() => ['top','front','left'].every(kind=>{const v=app.views[kind];const p=v.screen([0,0,0]);return v.findSnapPoint(...p).kind==='origin';})""")
 page.evaluate("app.activeTool='planet'")
 x,y=page.evaluate('app.views.top.screen([0,0,0])');box=page.locator('#canvasTop').bounding_box()
 page.mouse.click(box['x']+x,box['y']+y)
 assert page.evaluate('app.bodies.length')==1,'planet was not added'
 assert page.evaluate('app.bodies[0].pos')==[0,0,0],'snap did not place planet at origin'
 page.evaluate("app.settings.amplifier=2e9;app.select({type:'node',pos:[31250,31250,0]});app.dirty2d=true;")
 page.wait_for_timeout(450)
 inspector=page.locator('#inspectorContent')
 assert 'NEUTRALNA POZICIJA' in inspector.inner_text()
 assert 'PRIKAZANA POZICIJA' in inspector.inner_text()
 assert 'METRIČKI VIŠAK' in inspector.inner_text()
 before=inspector.locator('[data-metric-excess]').get_attribute('data-metric-excess')
 page.evaluate('app.settings.amplifier=200;app.updateInspector();app.dirty2d=true')
 after=inspector.locator('[data-metric-excess]').get_attribute('data-metric-excess')
 assert before==after, f'physical metric changed with visual multiplier: {before} -> {after}'
 page.evaluate('app.settings.amplifier=2e9;app.updateInspector();app.dirty2d=true')
 page.wait_for_timeout(120)
 page.screenshot(path='/mnt/data/spacetime-lab-0.3.2-node-preview.png',full_page=True)
 assert not errors,errors
 print('NODE BROWSER PASS: zero snap placement, neutral + displayed readouts, metric independent from amplifier, no page errors')
 browser.close()
