# Browser provera pona?anja aplikacije. Putanju do Chromium-a prilagoditi lokalnom okru?enju; la?ni WebGL ne potvr?uje stvarni GPU prikaz.
"""Browser regression: perspective-correct gizmo, fixed zoom scaling, 3D axis drag."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from math import hypot,acos,pi
HTML=Path(__file__).resolve().parents[1].joinpath('demo-standalone.html').read_text(encoding='utf8')
FAKE='''() => {const old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(t==='webgl2')return new Proxy({}, {get(_o,p){if(p==='getShaderParameter'||p==='getProgramParameter')return ()=>true;if(p==='getShaderInfoLog'||p==='getProgramInfoLog')return ()=>'';if(p==='getAttribLocation')return (_p,n)=>n==='aPosition'?0:1;if(p==='getUniformLocation')return ()=>({});if(['createShader','createProgram','createBuffer'].includes(p))return ()=>({});if(p==='getError')return ()=>0;return ()=>{};}});return old.call(this,t,...a);}}'''
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1440,'height':850},device_scale_factor=1)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.evaluate(FAKE);page.set_content(HTML,wait_until='load')
 page.wait_for_function('Boolean(window.app && app.glView && app.glView.lastVP)')
 page.evaluate("app.createAt([0,0,0],'planet')")
 page.evaluate('app.glView.render()')
 rect=page.locator('#canvas3d').bounding_box()
 assert rect and rect['height']>100,rect
 handles=page.evaluate('''() => app.glView.gizmoHandles()''')
 assert len(handles)==3
 vec=lambda h:(h['tip'][0]-h['origin'][0],h['tip'][1]-h['origin'][1])
 angle=lambda a,b:acos(max(-1,min(1,(vec(a)[0]*vec(b)[0]+vec(a)[1]*vec(b)[1])/(hypot(*vec(a))*hypot(*vec(b))))))*180/pi
 for i in range(3):
  for j in range(i+1,3): assert abs(angle(handles[i],handles[j])-120)<0.1, (i,j,angle(handles[i],handles[j]))
 before=[hypot(*vec(h)) for h in handles]
 page.evaluate('app.glView.zoom(-120);app.glView.render()')
 after=[hypot(*vec(h)) for h in page.evaluate('app.glView.gizmoHandles()')]
 assert all(abs(x-y)<.01 for x,y in zip(before,after)), (before,after)
 # Actual screen-projected Z arrow moves the Z coordinate through original hit logic
 zhandle=page.evaluate('app.glView.gizmoHandles()[2]')
 x,y=zhandle['tip']
 initial=page.evaluate('app.selectedBody().pos[2]')
 page.mouse.move(rect['x']+x,rect['y']+y);page.mouse.down()
 page.mouse.move(rect['x']+x+20,rect['y']+y-35,steps=4);page.mouse.up()
 assert page.evaluate('app.selectedBody().pos[2]')!=initial,'3D gizmo Z drag should move object'
 # End-on axis is a circle at origin and can be dragged with vertical mouse motion.
 page.evaluate('''() => {app.selectedBody().pos=[0,0,0];app.glView.cam.pos=[0,-700,0];app.glView.cam.yaw=0;app.glView.cam.pitch=0;app.glView.render();}''')
 endon=page.evaluate('app.glView.gizmoHandles()[1]')
 assert endon['endOn']
 center=endon['origin'];initial=page.evaluate('app.selectedBody().pos[1]')
 page.mouse.move(rect['x']+center[0],rect['y']+center[1]);page.mouse.down()
 page.mouse.move(rect['x']+center[0],rect['y']+center[1]-40,steps=3);page.mouse.up()
 assert page.evaluate('app.selectedBody().pos[1]')!=initial,'End-on gizmo Y drag should move object'
 page.locator('#btn2d').click();page.wait_for_timeout(120)
 viewrect=page.locator('#canvasTop').bounding_box();assert viewrect and viewrect['height']>100
 origin=page.evaluate('app.views.top.screen(app.selectedBody().pos)');x,y=origin[0]+84,origin[1]
 assert page.evaluate(f'app.views.top.findGizmo({x},{y})')==0
 page.evaluate('app.views.top.ppu*=8;app.dirty2d=true')
 origin=page.evaluate('app.views.top.screen(app.selectedBody().pos)');x,y=origin[0]+84,origin[1]
 assert page.evaluate(f'app.views.top.findGizmo({x},{y})')==0
 assert not errors,errors
 print('GIZMO BROWSER PASS: isometric 3D directions, fixed zoom, Z drag, end-on Y drag, 2D fixed handles')
 browser.close()
