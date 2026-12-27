import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { PARTS, buildReducer, MAT, hotMat } from './parts.js';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => t * t * (3 - 2 * t);

function makeView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  const camera = new THREE.PerspectiveCamera(30, 1, 5, 5000);
  const key = new THREE.DirectionalLight(0xfff0d8, 2.6);
  key.position.set(220, 420, 300); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.normalBias = 0.6; key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -320, right: 320, top: 320, bottom: -320, far: 1300 });
  const rim = new THREE.DirectionalLight(0x8fe0c8, 1.4); rim.position.set(-300, 140, -260);
  scene.add(key, rim);
  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  new ResizeObserver(size).observe(canvas); size();
  const v = { renderer, scene, camera, visible: true };
  new IntersectionObserver(e => { v.visible = e[0].isIntersecting; }).observe(canvas);
  return v;
}

function start() {
  // ---- abertura: a rolagem monta o redutor
  const hero = makeView($('heroCanvas')), red = buildReducer();
  hero.scene.add(red.root);
  let shown = 0, angle = 0;
  function heroFrame(dt) {
    const sec = $('topo'), want = clamp(scrollY / (sec.offsetHeight - innerHeight));
    shown = calm ? want : shown + (want - shown) * (1 - Math.exp(-dt * 7));
    const build = ease(clamp(shown / 0.72)), narrow = hero.camera.aspect < 0.9;
    red.explode(1 - build);
    if (!calm) angle += dt * 0.9 * ease(clamp((shown - 0.62) / 0.3));
    red.turn(angle);
    const az = 0.95 - build * 0.6 + (calm ? 0 : Math.sin(performance.now() / 5000) * 0.04), d = (narrow ? 1500 : 980) - build * (narrow ? 300 : 300);
    hero.camera.position.set(Math.sin(az) * d, 250 - build * 90, Math.cos(az) * d);
    hero.camera.lookAt(0, narrow ? -90 : -25, 0);
    const shift = narrow ? 0 : 0.21 * (1 - build) - 0.12 * build;
    const w = hero.renderer.domElement.clientWidth, h = hero.renderer.domElement.clientHeight;
    hero.camera.setViewOffset(w, h, -shift * w, 0, w, h);
    const out = clamp(shown / 0.28); $('heroText').style.opacity = 1 - out; $('heroText').style.transform = `translateY(${-out * 60}px)`; $('heroText').inert = out > 0.9;
    $('ratio').style.opacity = clamp((shown - 0.72) / 0.16);
    hero.renderer.render(hero.scene, hero.camera);
  }

  // ---- bancada
  const b = makeView($('benchCanvas')), ctl = new OrbitControls(b.camera, $('benchCanvas'));
  ctl.enableDamping = true; ctl.enableZoom = false; ctl.enablePan = false; ctl.autoRotateSpeed = 1.1; ctl.autoRotate = !calm;
  ctl.touches.ONE = THREE.TOUCH.ROTATE;
  const holder = new THREE.Group(); b.scene.add(holder);
  const asm = buildReducer();
  let part, step = 0, shownObj, grow = 1, playing = 0, quiz = false, edges = true, xray = false, explodeTo = 0, explodeNow = 0, spinA = 0;

  const dispose = o => o && o.traverse(m => m.geometry && m.geometry.dispose());
  const build = (p, i) => { const g = new THREE.Group(); g.add(p.steps[i][2]()); if (p.upright) g.rotation.x = -Math.PI / 2; else g.rotation.y = Math.PI / 2; return g; };
  const look = () => holder.traverse(m => { if (m.name === 'edges') m.visible = edges || m.material === hotMat; });
  function frame(obj, k = 1) {
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const half = Math.atan(Math.tan(Math.PI / 12) * Math.min(1, b.camera.aspect));
    const d = r / Math.sin(half) * k; ctl.target.copy(c); b.camera.position.copy(c).add(new THREE.Vector3(0.62, 0.52, 0.78).normalize().multiplyScalar(d)); ctl.update();
  }
  function show(i) {
    step = i;
    if (part.assembly) { asm.focus(part.steps[i]?.[0]); look(); }
    else { if (shownObj) { holder.remove(shownObj); dispose(shownObj); } shownObj = build(part, i); holder.add(shownObj); grow = part.steps[i][3] && !calm ? 0.02 : 1; look(); }
    drawTree();
  }
  function drawTree() {
    $('steps').replaceChildren(...part.steps.map(([n, d], i) => {
      const li = document.createElement('li'), bt = document.createElement('button'), t = document.createElement('b'), s = document.createElement('span');
      const secret = quiz && i > step;
      t.textContent = secret ? '?' : n; s.textContent = secret ? 'a descobrir' : d; bt.append(t, s); bt.disabled = secret;
      li.className = i === step ? 'on' : part.assembly || i < step ? 'done' : 'off'; if (i === step) bt.setAttribute('aria-current', 'step');
      bt.onclick = () => { stop(); show(i); if (quiz) ask(); }; li.append(bt); return li;
    }));
  }
  function stop() { clearTimeout(playing); playing = 0; $('play').textContent = part.assembly ? 'Desmontar' : 'Reproduzir'; }
  function ask() {
    const q = $('quiz'); q.hidden = false; q.replaceChildren();
    const p = document.createElement('p'); q.append(p);
    if (step === part.steps.length - 1) { p.textContent = 'Peça completa. Você acertou a sequência inteira.'; return; }
    p.textContent = 'Qual operação vem agora?';
    const right = part.steps[step + 1][0], pool = [...new Set(PARTS.filter(x => !x.assembly).flatMap(x => x.steps.map(s => s[0])))].filter(n => n !== right && n !== 'Esboço');
    const opts = [right, ...pool.sort(() => Math.random() - 0.5).slice(0, 2)].sort(() => Math.random() - 0.5), row = document.createElement('div');
    opts.forEach(o => { const x = document.createElement('button'); x.textContent = o; x.onclick = () => { if (o === right) { show(step + 1); ask(); } else { x.className = 'wrong'; x.disabled = true; p.textContent = 'Ainda não. Observe a forma e tente outra.'; } }; row.append(x); });
    q.append(row);
  }
  function endQuiz() { quiz = false; $('quiz').hidden = true; $('challenge').textContent = 'Desafio'; }
  function choose(p) {
    part = p; stop(); endQuiz(); holder.clear(); if (shownObj) { dispose(shownObj); shownObj = null; }
    [...$('picker').children].forEach((x, i) => x.setAttribute('aria-pressed', PARTS[i] === p));
    $('partName').textContent = p.name; $('partLevel').textContent = p.level;
    $('explodeWrap').hidden = !p.assembly; $('challenge').hidden = !!p.assembly;
    explodeTo = explodeNow = 0; $('explode').value = 0; asm.explode(0);
    if (p.assembly) { holder.add(asm.root); frame(asm.root, 1.12); show(4); }
    else { const full = build(p, p.steps.length - 1); frame(full); dispose(full); show(p.steps.length - 1); }
  }
  // miniaturas renderizadas dos proprios modelos
  const oldSize = b.renderer.getSize(new THREE.Vector2()), oldPR = b.renderer.getPixelRatio(), oldAspect = b.camera.aspect;
  b.renderer.setPixelRatio(1); b.renderer.setSize(400, 250, false); b.camera.aspect = 1.6; b.camera.updateProjectionMatrix();
  PARTS.forEach(p => {
    const o = p.assembly ? asm.root : build(p, p.steps.length - 1); o.traverse(m => { if (m.name === 'hot') m.visible = false; });
    holder.add(o); frame(o, 0.78); b.renderer.render(b.scene, b.camera);
    const bt = document.createElement('button'), im = new Image(), t = document.createElement('b'), l = document.createElement('div');
    im.src = b.renderer.domElement.toDataURL(); im.alt = ''; t.textContent = p.name; l.className = 'mute'; l.textContent = p.level; bt.append(im, t, l); bt.onclick = () => choose(p); $('picker').append(bt);
    holder.remove(o); if (!p.assembly) dispose(o);
  });
  b.renderer.setPixelRatio(oldPR); b.renderer.setSize(oldSize.x, oldSize.y, false); b.camera.aspect = oldAspect; b.camera.updateProjectionMatrix();

  $('play').onclick = () => {
    if (part.assembly) { explodeTo = explodeTo > 0.5 ? 0 : 1; $('explode').value = explodeTo; $('play').textContent = explodeTo ? 'Montar' : 'Desmontar'; return; }
    if (playing) return stop();
    endQuiz(); let i = 0; $('play').textContent = 'Parar';
    const next = () => { show(i++); if (i < part.steps.length) playing = setTimeout(next, 1300); else stop(); };
    next();
  };
  $('challenge').onclick = () => { stop(); if (quiz) { endQuiz(); drawTree(); return; } quiz = true; $('challenge').textContent = 'Sair do desafio'; show(0); ask(); };
  $('explode').oninput = e => { explodeTo = +e.target.value; $('play').textContent = explodeTo > 0.5 ? 'Montar' : 'Desmontar'; };
  const toggle = (id, fn) => { $(id).onclick = () => { const on = $(id).getAttribute('aria-pressed') !== 'true'; $(id).setAttribute('aria-pressed', on); fn(on); }; };
  toggle('tEdges', on => { edges = on; look(); });
  toggle('tXray', on => { xray = on; });
  toggle('tSpin', on => { ctl.autoRotate = on; }); $('tSpin').setAttribute('aria-pressed', !calm);
  choose(PARTS[3]);

  function benchFrame(dt) {
    if (grow < 1) { grow = Math.min(1, grow + dt * 1.8); shownObj?.children[0].scale.set(1, 1, Math.max(0.02, ease(grow))); }
    if (part.assembly) { explodeNow += (explodeTo - explodeNow) * (1 - Math.exp(-dt * 5)); asm.explode(explodeNow); if (!calm && ctl.autoRotate && explodeNow < 0.02) spinA += dt * 0.8; asm.turn(spinA); }
    ctl.update(dt);
    // o raio X vale so para a bancada: os materiais sao compartilhados com a abertura
    const set = on => Object.values(MAT).forEach(m => { if (m.transparent !== on) { m.transparent = on; m.needsUpdate = true; } m.opacity = on ? 0.28 : 1; m.depthWrite = !on; });
    if (xray) set(true); b.renderer.render(b.scene, b.camera); if (xray) set(false);
  }

  let last = performance.now();
  (function tick(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (hero.visible) heroFrame(dt); if (b.visible) benchFrame(dt);
    requestAnimationFrame(tick);
  })(last);
}

PARTS.forEach(p => {
  const tr = document.createElement('tr');
  const learn = { flange: 'Extrusão, furo e padrão circular', suporte: 'Nervura e planos de esboço', eixo: 'Revolução e rasgo de chaveta', engrenagem: 'Perfil evolvente e padrão de dentes', redutor: 'Montagem, ajuste e relação de transmissão' }[p.id];
  [p.name, p.level, p.assembly ? '21 componentes' : p.steps.length, learn].forEach(t => { const td = document.createElement('td'); td.textContent = t; tr.append(td); });
  $('rows').append(tr);
});
const vids = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !calm) e.target.play().catch(() => {}); else e.target.pause(); }), { threshold: 0.2 });
document.querySelectorAll('video').forEach(v => { if (calm) v.controls = true; vids.observe(v); });
try { start(); } catch (err) { console.error(err); $('partName').textContent = 'O 3D não abriu. Ative a aceleração gráfica (WebGL) no navegador.'; }
