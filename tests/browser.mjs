// Optional integration checks. Playwright drives the installed browser from
// the real file:// menu. Nothing from this file is shipped with the game.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const edge = process.argv.includes('--edge');
const executablePath = process.env.BROWSER_PATH || (edge ?
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' :
  'C:/Program Files/Google/Chrome/Application/chrome.exe');
assert.ok(existsSync(executablePath), 'Set BROWSER_PATH to the browser executable.');
const browser = await chromium.launch({
  executablePath, headless:true, args:['--enable-gpu','--ignore-gpu-blocklist','--disable-renderer-backgrounding','--disable-background-timer-throttling']
});
const p = await browser.newPage({viewport:{width:1600,height:900}});
const errors = [];
p.setDefaultTimeout(32000);
p.on('pageerror',e=>errors.push(e.stack));
p.on('console',m=>{ if (m.type()==='error') errors.push(m.text().slice(0,400)); });
p.on('request',r=>{ if (/^https?:/.test(r.url()) && !process.env.GAME_URL) errors.push('External request '+r.url()); });
const press = code=>p.keyboard.press(code);
const until = (fn,timeout=8000)=>p.waitForFunction(fn,undefined,{timeout});
// First entry into survival compiles the WebGPU pipelines behind the loading
// card (about 10-45 s on a cold process), so allow for that before playing.
const playing = ()=>until(()=>window.game?.state==='playing' && document.pointerLockElement?.id==='field',150000);
const pause = async()=>{
  if(await p.evaluate(()=>game.state==='playing'))await press('KeyP');
  await until(()=>game.state!=='playing'&&!document.pointerLockElement);
};
const restart = async()=>{
  await pause();
  await p.click('#rf-retry');
  await playing();
  assert.ok(await p.evaluate(()=>game.health===100&&game.kills===0&&game.horde.wave===1&&
    game.gear.slot===0&&game.gear.items[2].rounds===12&&game.gear.items[3].rounds===30&&
    game.gear.items[4].rounds===1&&!game.gear.aimHeld&&game.rockets.projectiles.length===0&&
    game.rockets.stages.every(s=>!s.broken&&!s.progress&&s.barriers.every(b=>b.enabled))&&
    game.player.keys.size===0&&game.player.x===0&&game.player.z===-77&&
    game.horde.pool.filter(u=>u.active).length===2&&game.fx.bags.filter(b=>b.visible).length===2&&
    game.debris.large.length===0&&game.debris.active===0));
};

async function checkTour() {
  await p.click('#visit');
  await p.waitForSelector('#boot.off',{state:'attached'});
  await until(()=>document.getElementById('where').textContent.includes('中加楼'));
  await press('KeyG');
  await until(()=>document.body.classList.contains('flying'));
  await press('KeyG');
  await press('KeyM');
  await p.click('#classroom');
  await until(()=>document.getElementById('where').textContent.includes('双语教室'));
  await p.click('#tourHome');
  await p.waitForSelector('#modes');
  console.log('PASS tour, drone, map, classroom, main menu');
}

async function checkMovement() {
  await press('KeyV');
  await until(()=>game.gear.weight>.9);
  await p.keyboard.down('Shift');
  await p.keyboard.down('w');
  await until(()=>game.player.z<-85.55);
  assert.ok(await p.evaluate(()=>game.player.speed>7.5&&!game.gear.inspecting&&game.gear.weight<.01));
  await press('KeyC');
  await until(()=>game.player.z<-89.4&&game.player.slide>0);
  assert.ok(await p.evaluate(()=>game.player.eye<.94));
  await p.evaluate(()=>document.exitPointerLock());
  await until(()=>game.state==='paused');
  await p.keyboard.up('w');await p.keyboard.up('Shift');
  assert.ok(await p.evaluate(()=>!game.player.keys.size&&!game.player.speed&&!game.player.slide));
  await p.click('#rf-play');await playing();
  await p.waitForTimeout(260);
  assert.ok(await p.evaluate(()=>!game.player.low&&game.player.eye>1.61&&game.space.clear(0,-92,.33,1.83)));
  const spike=await p.evaluate(()=>{const y=game.player.yaw;
    document.dispatchEvent(new MouseEvent('mousemove',{movementX:50000,movementY:-30000}));return game.player.yaw-y;});
  assert.equal(spike,0,'a pointer-lock teleport spike must not fling the view');
  await p.mouse.move(731,420);
  await until(()=>game.player.yaw!==0);
  await restart();
  console.log('PASS look, sprint, slide, clearance, recovery, collision, lock loss, restart');
}

async function checkCombat() {
  await press('KeyV');await until(()=>game.gear.weight>.93);
  await p.mouse.down();
  await until(()=>game.gear.attack>=0&&!game.gear.inspecting);
  await p.mouse.up();
  await until(()=>game.gear.attack<0);
  await press('Digit2');await until(()=>game.gear.slot===1&&!game.gear.change);
  await p.mouse.down();
  await until(()=>game.gear.charge>.41);
  await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await until(()=>game.state==='paused');
  await p.mouse.up();
  assert.ok(await p.evaluate(()=>!game.gear.trigger&&!game.gear.charge&&!game.gear.reload));
  await p.click('#rf-play');await playing();
  // Place a pair on the sight line to check the single-target hit.
  await p.evaluate(()=>{
    const h=game.horde;
    for(const u of h.pool)h.disable(u);
    h.spawn(0,-84,0);h.spawn(.99,-84,1);
  });
  await p.mouse.down();
  await until(()=>game.gear.charge===1);
  await p.mouse.up();
  await until(()=>game.kills===1&&game.horde.pool.some(u=>u.active&&u.hp===76));
  await press('KeyQ');await until(()=>game.gear.slot===0&&!game.gear.change);
  await restart();
  // Unmodified encounter from spawn.
  await p.mouse.down();
  await until(()=>game.kills>=1,16000);
  await p.mouse.up();
  await until(()=>game.horde.pool.some(u=>u.down>.83));
  await until(()=>game.health<100,21000);
  await p.evaluate(()=>{game.player.x=5.2;game.player.z=-86.8;});
  await until(()=>game.fx.heal>0&&!game.fx.bags[0].visible);
  await until(()=>game.state==='lost',45000);
  await restart();
  console.log('PASS inspect interrupts, bow, focus loss, melee, fall, damage, pickup, defeat, reset');
}

async function checkFirearms() {
  await press('Digit3');
  await until(()=>game.gear.slot===2&&!game.gear.change);
  await press('KeyV');
  await until(()=>game.gear.weight>.95);
  // Place two separated targets on the same line of sight.
  await p.evaluate(()=>{
    const h=game.horde;
    for(const u of h.pool)h.disable(u);
    h.spawn(0,-83,0);h.spawn(0,-86,0);
  });
  await p.mouse.down();
  await until(()=>game.gear.rounds===11&&!game.gear.inspecting);
  await p.waitForTimeout(505);
  await p.mouse.up();
  assert.ok(await p.evaluate(()=>game.gear.rounds===11&&!game.kills&&game.horde.pool.some(u=>u.hp===44)));
  await p.mouse.down();await p.mouse.up();
  await until(()=>game.kills===1&&game.gear.rounds===10);
  await press('KeyR');
  await until(()=>game.gear.reload>.7);
  await press('Digit4');
  await until(()=>game.gear.slot===3&&!game.gear.change);
  await p.mouse.down();
  await until(()=>game.gear.rounds<=25&&game.kills>=2);
  await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await until(()=>game.state==='paused');
  await p.mouse.up();
  const rounds=await p.evaluate(()=>game.gear.rounds);
  await p.click('#rf-play');await playing();
  await p.waitForTimeout(320);
  assert.ok(await p.evaluate(n=>game.gear.rounds===n&&!game.gear.trigger,rounds));
  await press('KeyQ');
  await until(()=>game.gear.slot===2&&!game.gear.change);
  assert.ok(await p.evaluate(()=>game.gear.rounds===10&&!game.gear.reload));
  await press('KeyR');await until(()=>game.gear.rounds===12&&!game.gear.reload);
  await p.mouse.wheel(0,120);
  await until(()=>game.gear.slot===3&&!game.gear.change);
  await press('KeyV');await until(()=>game.gear.inspecting);
  await p.mouse.down();
  await until(()=>game.gear.empty&&game.gear.reload>0);
  await until(()=>game.gear.rounds>=27&&!game.gear.reload);
  await until(()=>game.gear.rounds<=26);
  await p.mouse.up();
  await restart();
  console.log('PASS taps, hold, damage, magazine state, interrupted/manual/automatic reload, blur, wheel and reset');
}

async function checkAimAndLauncher() {
  const right={button:'right'};
  await p.mouse.down(right);await p.waitForTimeout(120);
  assert.ok(await p.evaluate(()=>!game.gear.aimHeld));
  await p.mouse.up(right);
  for(let k=2;k<=5;k++){
    await press('Digit'+k);
    await p.waitForFunction(n=>game.gear.slot===n-1&&!game.gear.change,k);
    await press('KeyV');await until(()=>game.gear.inspecting);
    await p.mouse.down(right);
    await until(()=>game.gear.aim>.96&&game.camera.fov<47&&!game.gear.inspecting);
    if(k===4) {
      await p.evaluate(()=>document.exitPointerLock());
      await until(()=>game.state==='paused'&&!game.gear.aimHeld);
      await p.click('#rf-play');await playing();
    }
    await p.mouse.up(right);
    await until(()=>game.gear.aim<.01&&game.camera.fov>67.5);
  }
  await p.evaluate(()=>{
    const h=game.horde;
    for(const u of h.pool)h.disable(u);
    h.spawn(0,-84,0);h.spawn(.95,-84,1);
  });
  await p.mouse.down(right);
  await until(()=>game.gear.aim>.97);
  await p.mouse.down();await p.mouse.up();
  await until(()=>game.gear.empty&&game.kills===2);
  await until(()=>game.gear.reload>0&&game.gear.aim<.2);
  await until(()=>game.gear.rounds===1&&game.gear.aim>.92);
  await p.mouse.up(right);
  await restart();
  console.log('PASS aiming with four ranged items, loss of lock, rocket burst, reload and recovery');
}

async function checkScenery(){
  assert.equal(await p.evaluate(()=>game.rockets.stages.length),15);
  await p.keyboard.down('Tab');
  await p.keyboard.press('Digit5');
  await p.keyboard.up('Tab');
  await until(()=>game.gear.slot===4&&!game.gear.change);
  await p.evaluate(()=>{
    game.player.x=12;game.player.z=-52;
    game.player.yaw=Math.PI;game.player.pitch=.405;
  });
  await p.mouse.down();await p.mouse.up();
  await until(()=>game.rockets.stages[0].broken>0);
  assert.ok(await p.evaluate(()=>{
    const [main,...others]=game.rockets.stages;
    return main.progress>=1&&main.broken<main.cells.length&&
      others.every(s=>!s.broken)&&game.debris.released>0;
  }));
  await until(()=>game.debris.contacts>0);
  await restart();
  console.log('PASS equipment wheel, targeted destruction, debris collision and reset');
}

async function checkWaves(realTime) {
  // Steering uses only the nearest live creature and the normal mouse-look
  // path. No change to damage, health, enemy spawning or timers.
  await p.mouse.down();
  const result=await p.evaluate(async realTime=>{
    const g=game,p=g.player;
    const waves=[], intervals=[], stalls=[];
    let last;
    function aim() {
      const targets=g.horde.pool.filter(u=>u.active&&u.hp>0);
      const d=u=>Math.hypot(u.x-p.x,u.z-p.z);
      const u=targets.sort((a,b)=>d(a)-d(b))[0];
      if(u){
        const dx=Math.atan2(p.x-u.x,p.z-u.z)-p.yaw;
        const movementX=Math.round(-Math.atan2(Math.sin(dx),Math.cos(dx))/.00215);
        // Feed realistic small per-event deltas; a single synthetic 1500 px
        // jump is now correctly treated as a pointer-lock spike by lookEvent.
        const sign=movementX<0?-1:1;
        for(let left=Math.abs(movementX);left>0;left-=36)
          document.dispatchEvent(new MouseEvent('mousemove',{movementX:Math.min(36,left)*sign}));
      }
      if(g.horde.wave>waves.length)waves.push(Math.round(g.elapsed));
    }
    if(realTime)await new Promise(resolve=>{
      function frame(now){
        if(last!==undefined) {
          intervals.push(now-last);
          if(now-last>50)stalls.push([g.elapsed,now-last,g.horde.wave,g.kills]);
        }
        last=now;
        if(g.state!=='playing'||g.elapsed>300)return resolve();
        aim();requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    });
    else {
      cancelAnimationFrame(g.frameId);g.sound.pause();
      while(g.state==='playing'&&g.elapsed<300){aim();g.update(1/60);}
    }
    const result={state:g.state,waves,health:g.health,kills:g.kills,seconds:g.elapsed};
    if (realTime) {
      intervals.sort((a,b)=>a-b);
      const n=intervals.length;
      result.timing={samples:n,fps:n*1000/intervals.reduce((a,b)=>a+b,0),
        median:intervals[n>>1],p95:intervals[Math.floor(.95*n)],worst:intervals.at(-1),
        over50:stalls.length,stalls:stalls.slice(0,10)};
    }
    return result;
  },realTime);
  await p.mouse.up();
  console.log(realTime?'Real-time survival':'Accelerated survival',JSON.stringify(result));
  assert.equal(result.state,'won');
  assert.equal(result.kills,54);
  await p.click('#rf-play');await playing();
  await until(()=>game.horde.wave===7);
  await restart();
}

try {
  console.log(browser.version(),executablePath);
  await p.goto(process.env.GAME_URL||new URL('../index.html',import.meta.url).href);
  await checkTour();
  // Capture the instance in the test browser only. The distributed page
  // exposes no level skip, teleport, god mode or debug URL parameters.
  await p.evaluate(()=>{
    Rime.Session=class extends Rime.Session {
      constructor(...args){super(...args);window.game=this;}
    };
  });
  await p.click('#expedition');
await p.click('#rf-startSkip', { timeout: 90000 });
  await playing();
  assert.ok(await p.evaluate(()=>game.campus.solids.length>2000&&Number.isFinite(game.camera.position.y)));
  await checkMovement();
  await checkCombat();
  await checkFirearms();
  await checkAimAndLauncher();
  await checkScenery();

  await checkWaves(process.argv.includes('--realtime'));
  await pause();
  await p.click('#rf-pause .home');
  await p.waitForSelector('#modes');
  assert.deepEqual(errors,[]);
  console.log('PASS back to menu, no page errors');
} catch(err) {
  console.error(errors);
  console.error(await p.evaluate(()=>window.game&&[game.state,game.player.z,game.health,game.horde.wave,game.kills,game.debris.active]));
  throw err;
} finally {await browser.close();}
