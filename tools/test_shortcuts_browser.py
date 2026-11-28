# Browser provera pona?anja aplikacije. Putanju do Chromium-a prilagoditi lokalnom okru?enju; la?ni WebGL ne potvr?uje stvarni GPU prikaz.
"""End-to-end regression tests for shortcut panels, 2D snapping, and view options."""
from pathlib import Path
from playwright.sync_api import sync_playwright
HTML=Path(__file__).resolve().parents[1].joinpath('demo-standalone.html').read_text(encoding='utf8')
FAKE_WEBGL='''() => {
const old=HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext=function(type,...args){
 if(type==='webgl2')return new Proxy({}, {get(_obj,prop){
  if(prop==='getShaderParameter'||prop==='getProgramParameter')return ()=>true;
  if(prop==='getShaderInfoLog'||prop==='getProgramInfoLog')return ()=>'';
  if(prop==='getAttribLocation')return (_,name)=>name==='aPosition'?0:1;
  if(prop==='getUniformLocation')return ()=>({});
  if(prop==='createShader'||prop==='createProgram'||prop==='createBuffer')return ()=>({});
  if(prop==='getError')return ()=>0;
  return ()=>{};
 }});
 return old.call(this,type,...args);
}
}'''
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1536,'height':900},device_scale_factor=1)
 errors=[]
 page.on('pageerror', lambda e:errors.append(str(e)))
 page.evaluate(FAKE_WEBGL)
 page.set_content(HTML,wait_until='load')
 page.wait_for_function('Boolean(window.app && window.app.glView && window.app.quickSources)')
 # 3D overlay and right panel bind to same setting.
 assert page.locator('#gridSurfaceQuick').is_visible()
 page.locator('#gridVolumeQuick').click()
 assert page.evaluate('app.settings.gridType')=='volume'
 assert page.locator('#gridType').input_value()=='volume'
 assert page.locator('#gridVolumeQuick').get_attribute('aria-pressed')=='true'
 page.locator('#gridType').select_option('surface')
 assert page.locator('#gridSurfaceQuick').get_attribute('aria-pressed')=='true'
 # Bottom scale editor uses the same physical scalar as the right control.
 page.locator('#footerWorldScale').fill('250.000')
 page.locator('#footerWorldScale').press('Tab')
 assert page.evaluate('app.settings.worldScale')==250000
 assert page.locator('#worldScale').input_value()=='250.000'
 page.locator('#worldScale').fill('1.250.000')
 page.locator('#worldScale').press('Tab')
 assert page.locator('#footerWorldScale').input_value()=='1.250.000'
 # Keyboard digit shortcuts open all six; panels have independent close/toggle.
 page.locator('#canvas3d').click(position={'x':15,'y':16})
 page.keyboard.press('Digit1')
 assert page.locator('.quick-panel[data-quick-index="1"]').count()==1
 page.keyboard.press('Digit1')
 assert page.locator('.quick-panel[data-quick-index="1"]').count()==0
 for n in range(1,7):
  page.keyboard.press(f'Digit{n}')
  assert page.locator(f'.quick-panel[data-quick-index="{n}"]').is_visible()
 assert page.locator('.quick-panel').count()==6
 # Collapsing sidebar does not remove shortcuts.
 page.locator('#collapseRight').click()
 assert page.locator('#rightpanel').get_attribute('class').find('collapsed')!=-1
 assert page.locator('.quick-panel').count()==6
 # Shortcut scale input updates original and footer even while right sidebar collapsed.
 panel4=page.locator('.quick-panel[data-quick-index="4"]')
 panel4.locator('[data-mirror-id="worldScale"]').fill('2.500.000')
 panel4.locator('[data-mirror-id="worldScale"]').press('Tab')
 assert page.evaluate('app.settings.worldScale')==2500000
 assert page.locator('#footerWorldScale').input_value()=='2.500.000'
 # A different mirror setting forwards through the original controller.
 panel2=page.locator('.quick-panel[data-quick-index="2"]')
 panel2.locator('[data-mirror-id="cameraSpeedInput"]').fill('33')
 panel2.locator('[data-mirror-id="cameraSpeedInput"]').press('Tab')
 assert page.evaluate('app.glView.cam.speed')==33
 # Setting grid type from quick panel syncs viewport controls.
 panel4.locator('[data-mirror-id="gridType"]').select_option('volume')
 assert page.evaluate('app.settings.gridType')=='volume'
 assert page.locator('#gridVolumeQuick').get_attribute('aria-pressed')=='true'
 # Digits inside active input are NOT shortcuts.
 page.locator('#footerWorldScale').focus()
 old=page.locator('.quick-panel').count()
 page.keyboard.press('Digit3')
 assert page.locator('.quick-panel').count()==old
 page.locator('#btn2d').click()
 assert page.locator('#snapToggle').is_visible()
 # Close other windows to avoid click interception during placement.
 page.evaluate('''() => {for(const i of [...app.quickWindows.keys()])app.closeQuickPanel(i)}''')
 page.locator('#snapToggle').click()
 assert page.evaluate('app.snap2d') is True
 assert page.locator('#snapToggle').get_attribute('aria-pressed')=='true'
 page.wait_for_timeout(180)
 # Simulate one placement through the real canvas pointer path with SNAP enabled.
 page.evaluate("app.activeTool='planet'")
 rect=page.locator('#canvasTop').bounding_box()
 page.mouse.move(rect['x']+rect['width']*.53,rect['y']+rect['height']*.53)
 page.mouse.click(rect['x']+rect['width']*.53,rect['y']+rect['height']*.53)
 assert page.evaluate('app.bodies.length')==1
 # Grid spacing by axis and half-cell offset: every placement must land on an actual grid intersection.
 assert page.evaluate('''() => {
  const b=app.bodies[0],n=app.settings.lines,d=app.settings.dimX,step=d/n,first=-d/2+step/2;
  return [b.pos[0],b.pos[1]].every(v=>Math.abs((v-first)/step-Math.round((v-first)/step))<1e-8)&&b.pos[2]===0;
 }''')
 # 2D gizmo snap moves along the quantized axis.
 b0=page.evaluate('app.bodies[0].pos.slice()')
 page.evaluate('''() => {const v=app.views.top;app.bodies[0].pos[0]=v.snapAxis(0,app.bodies[0].pos[0]+app.settings.dimX/10);}''')
 assert page.evaluate('''() => {const v=app.views.top,b=app.bodies[0],step=app.settings.dimX/app.settings.lines,first=-app.settings.dimX/2+step/2;return Math.abs((b.pos[0]-first)/step-Math.round((b.pos[0]-first)/step))<1e-8;}''')
 # Snap hidden and activation blocked in 3D, but remembered when returning to 2D.
 page.locator('#btn3d').click()
 assert not page.locator('#snapToggle').is_visible()
 assert page.evaluate('app.mode')=='3d'
 page.evaluate('app.setSnap2D(false)')
 assert page.evaluate('app.snap2d') is False
 page.locator('#btn2d').click()
 assert page.locator('#snapToggle').get_attribute('aria-pressed')=='false'
 # Object panel mirrors dynamic list and deletes one item only.
 page.evaluate("app.createAt([0,0,0],'star')")
 page.locator('#canvasTop').click(position={'x':16,'y':85})
 page.keyboard.press('Digit1')
 popup=page.locator('.quick-panel[data-quick-index="1"]')
 assert popup.locator('[data-delete-id]').count()==2
 popup.locator('[data-delete-id]').first.click()
 assert page.evaluate('app.bodies.length')==1
 assert popup.locator('[data-delete-id]').count()==1
 popup.locator('[data-mirror-id="clearScene"]').click()
 assert page.locator('#sceneConfirm').is_visible()
 page.locator('#sceneConfirmApply').click()
 assert page.evaluate('app.bodies.length')==0
 assert popup.locator('[data-delete-id]').count()==0
 assert not errors,errors
 print('BROWSER SHORTCUTS PASS: 1–6 float panels, mirrored controls, unit scale, snap grid placements, 3D grid mode, object trash, scene clear, no JS errors')
 browser.close()
