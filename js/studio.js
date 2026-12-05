/* ============================================================
 * studio.js — SKY 试衣间 · 全功能工作室
 * 纯本地运行：动作库 / 场景 / 相机 / 拍照录像 / 搭配管理 / 收藏
 * 依赖（全局，前序脚本已定义）：
 *   W, CAT_ORDER, animState, scene, camera, renderer, controls, outfitGroup,
 *   applyEnv, ENV_PRESETS, ENV_ORDER, buildOutfit, renderGrid, renderWornList,
 *   currentSlotItems, applyAnimFrame, parseAnimPack, decodeAnimation,
 *   buildBoneMapping, fetchBytes, playSFX, renderPostFX, postFX, ground, resizeThree
 * ============================================================ */
'use strict';

(function () {

/* ---------------- 存储键 ---------------- */
const K = {
  preset: 'skyStudio.presets.v1',
  fav: 'skyStudio.favs.v1',
  pref: 'skyStudio.prefs.v1',
  worn: 'skyStudio.worn.v1',
};

/* ---------------- 动画包 ---------------- */
const PACKS = [
  { id: 'CharKidAnimPlayerAct',  label: '玩家动作 · 表情',  file: 'data/CharKidAnimPlayerAct.animpack' },
  { id: 'CharKidAnimGroundAct',  label: '地面动作 · 交互',  file: 'data/CharKidAnimGroundAct.animpack' },
  { id: 'CharKidAnimGroundState',label: '待机姿态 · 站姿',  file: 'data/CharKidAnimGroundState.animpack' },
  { id: 'CharKidAnimAdd',        label: '附加动作 · 叠加',  file: 'data/CharKidAnimAdd.animpack' },
];
let SEGS = null;              // data/animsegments.json
const packCache = new Map();  // id -> {ap, dec}
let curPack = null;           // {id, ap, dec, frames}

/* 播放器 */
const player = {
  on: false, start: 0, end: 0, speed: 1, loop: true,
  t0: 0, raf: 0, cur: 0,
};

/* ---------------- 场景/相机 ---------------- */
const SKY_PRESETS = {
  none:   { label: '关闭（纯色）' },
  dawn:   { label: '晨曦', top: 0x8fa7c9, mid: 0xf2c9a8, bot: 0xffd9b0, stars: 0, aurora: 0 },
  noon:   { label: '晴空', top: 0x4f9fd8, mid: 0xa9d8f2, bot: 0xe8f4ff, stars: 0, aurora: 0 },
  dusk:   { label: '暮色', top: 0x2b2038, mid: 0xa8552f, bot: 0xe8894d, stars: 0.25, aurora: 0 },
  night:  { label: '星夜', top: 0x05081a, mid: 0x101e3c, bot: 0x1d2b4d, stars: 1, aurora: 0 },
  aurora: { label: '极光', top: 0x03101a, mid: 0x0c3634, bot: 0x123a4a, stars: 0.7, aurora: 1 },
};
let skyMesh = null, skyUniforms = null, skyMode = 'none';

const CAMS = {
  full:  { label: '全身', pos: [0, 0.50, -2.20], tgt: [0, 0.45, 0], fov: 35 },
  half:  { label: '半身', pos: [0, 0.60, -1.35], tgt: [0, 0.58, 0], fov: 32 },
  face:  { label: '特写', pos: [0, 0.72, -0.78], tgt: [0, 0.70, 0], fov: 30 },
  low:   { label: '低角', pos: [0, 0.18, -1.85], tgt: [0, 0.55, 0], fov: 38 },
  side:  { label: '侧身', pos: [1.75, 0.55, -0.55], tgt: [0, 0.50, 0], fov: 35 },
  top:   { label: '俯视', pos: [0, 1.55, -1.25], tgt: [0, 0.42, 0], fov: 40 },
};
let camKey = 'full';

/* ---------------- 工具 ---------------- */
const $ = s => document.querySelector(s);
function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
}
function toast(msg, isErr) {
  let t = $('#stToast');
  if (!t) { t = el('div', 'st-toast'); t.id = 'stToast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.toggle('is-err', !!isErr);
  t.classList.add('is-on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('is-on'), 1900);
}
function jload(key, dflt) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? dflt : v; }
  catch (e) { return dflt; }
}
function jsave(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
function download(href, name) {
  const a = document.createElement('a');
  a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}
function stamp() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/* ============================================================
 * 一、样式
 * ============================================================ */
const CSS = `
.st-rail{position:absolute;left:10px;top:54px;z-index:32;display:flex;flex-direction:column;gap:6px}
.st-rail-btn{width:34px;height:34px;border-radius:6px;border:1px solid rgba(232,226,208,.18);
  background:rgba(17,16,14,.55);color:var(--wiki-text);font-size:11px;line-height:1.1;cursor:pointer;
  backdrop-filter:blur(4px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;
  transition:background .15s,border-color .15s}
.st-rail-btn:hover{background:rgba(232,226,208,.14);border-color:rgba(232,226,208,.4)}
.st-rail-btn.is-active{background:rgba(178,58,46,.22);border-color:rgba(178,58,46,.6)}
.st-rail-btn b{font-size:14px;font-weight:400}
.st-rail-btn span{font-size:9px;opacity:.8}
.st-card{position:absolute;left:52px;top:54px;z-index:33;width:276px;max-height:calc(100% - 84px);
  overflow-y:auto;background:rgba(15,14,12,.92);border:1px solid rgba(232,226,208,.22);border-radius:8px;
  box-shadow:0 12px 40px rgba(0,0,0,.55);backdrop-filter:blur(10px);font-size:12px;color:var(--wiki-text);
  scrollbar-width:thin;scrollbar-color:rgba(232,226,208,.2) transparent}
.st-card::-webkit-scrollbar{width:5px}
.st-card::-webkit-scrollbar-thumb{background:rgba(232,226,208,.2);border-radius:99px}
.st-card-head{display:flex;align-items:center;justify-content:space-between;padding:9px 11px;
  border-bottom:1px solid rgba(232,226,208,.12);font-weight:700;font-size:12.5px;letter-spacing:.03em;
  position:sticky;top:0;background:rgba(15,14,12,.97);z-index:2}
.st-x{width:20px;height:20px;border:none;background:transparent;color:var(--wiki-muted);font-size:15px;
  cursor:pointer;border-radius:4px;line-height:1}
.st-x:hover{background:rgba(232,226,208,.12);color:var(--wiki-text)}
.st-body{padding:9px 11px 12px}
.st-row{display:flex;align-items:center;gap:7px;margin-bottom:7px}
.st-row>label{width:64px;flex:0 0 auto;color:rgba(232,226,208,.66);font-size:11px}
.st-row input[type=range]{flex:1;min-width:0;accent-color:#b23a2e;height:16px}
.st-row input[type=text]{flex:1;min-width:0;padding:5px 7px;border-radius:4px;font-size:11.5px;
  border:1px solid rgba(232,226,208,.16);background:rgba(232,226,208,.04);color:var(--wiki-text);outline:none}
.st-row input[type=text]:focus{border-color:rgba(178,58,46,.55)}
.st-row select{flex:1;min-width:0;padding:5px 6px;border-radius:4px;font-size:11.5px;
  border:1px solid rgba(232,226,208,.16);background:rgba(23,22,19,.95);color:var(--wiki-text);outline:none}
.st-val{width:44px;flex:0 0 auto;text-align:right;font-size:10px;color:rgba(232,226,208,.5);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-btn{flex:1;padding:6px 0;border-radius:4px;border:1px solid rgba(232,226,208,.2);
  background:rgba(232,226,208,.06);color:var(--wiki-text);font-size:11.5px;cursor:pointer;
  transition:background .12s,border-color .12s}
.st-btn:hover{background:rgba(232,226,208,.14);border-color:rgba(232,226,208,.42)}
.st-btn.is-on{background:rgba(178,58,46,.24);border-color:rgba(178,58,46,.65)}
.st-btn--wide{width:100%;flex:none}
.st-sub{margin:10px 0 6px;font-size:10.5px;letter-spacing:.06em;color:rgba(232,226,208,.45);
  border-top:1px solid rgba(232,226,208,.1);padding-top:8px}
.st-hint{font-size:10.5px;color:rgba(232,226,208,.42);line-height:1.6;margin-top:6px}
.st-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}
.st-grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
.st-grid3 .st-btn,.st-grid4 .st-btn{padding:5px 0;font-size:11px}
.st-segs{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;max-height:190px;overflow-y:auto;padding-right:2px}
.st-segs::-webkit-scrollbar{width:4px}
.st-segs::-webkit-scrollbar-thumb{background:rgba(232,226,208,.2);border-radius:99px}
.st-seg{padding:4px 0;border-radius:3px;border:1px solid rgba(232,226,208,.14);background:rgba(232,226,208,.04);
  color:rgba(232,226,208,.72);font-size:10px;cursor:pointer;text-align:center;font-variant-numeric:tabular-nums}
.st-seg:hover{background:rgba(232,226,208,.12);color:var(--wiki-text)}
.st-seg.is-on{background:rgba(178,58,46,.3);border-color:rgba(178,58,46,.7);color:#fff}
.st-list{display:flex;flex-direction:column;gap:4px;max-height:150px;overflow-y:auto}
.st-li{display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:4px;
  border:1px solid rgba(232,226,208,.1);background:rgba(232,226,208,.04);font-size:11px}
.st-li span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-li button{border:none;background:transparent;color:var(--wiki-muted);cursor:pointer;font-size:11px;padding:0 2px}
.st-li button:hover{color:#e08a7d}
.st-toast{position:fixed;left:50%;bottom:56px;transform:translate(-50%,12px);z-index:9999;
  padding:8px 16px;border-radius:99px;background:rgba(20,19,16,.94);border:1px solid rgba(232,226,208,.24);
  color:var(--wiki-text);font-size:12px;opacity:0;pointer-events:none;transition:opacity .22s,transform .22s}
.st-toast.is-on{opacity:1;transform:translate(-50%,0)}
.st-toast.is-err{border-color:rgba(178,58,46,.8);color:#f0b6ac}
.wiki-icon-btn .st-fav{position:absolute;right:1px;top:0;font-size:10px;line-height:1;color:rgba(232,226,208,.22);
  cursor:pointer;padding:1px 2px}
.wiki-icon-btn .st-fav:hover{color:#ffd479}
.wiki-icon-btn .st-fav.is-on{color:#ffcf5c;text-shadow:0 0 6px rgba(255,207,92,.7)}
@media (max-width:768px){
  .st-rail{top:auto;bottom:calc(52dvh + 14px);left:8px;gap:4px}
  .st-rail-btn{width:30px;height:30px}
  .st-card{left:8px;right:8px;width:auto;top:auto;bottom:calc(52dvh + 14px);max-height:46dvh}
}
`;

/* ============================================================
 * 二、动作库
 * ============================================================ */
async function ensurePack(id) {
  if (curPack && curPack.id === id) return curPack;
  let cached = packCache.get(id);
  if (!cached) {
    const meta = PACKS.find(p => p.id === id);
    const raw = await fetchBytes(meta.file);
    const ap = parseAnimPack(raw);
    const dec = decodeAnimation(ap);
    cached = { ap, dec };
    packCache.clear();          // 只留一个，控制内存
    packCache.set(id, cached);
  }
  curPack = { id, ap: cached.ap, dec: cached.dec, frames: cached.dec ? cached.dec.frameCount : 1 };
  remapParts();
  return curPack;
}

function remapParts() {
  if (!curPack) return;
  for (const part of animState.skinnedParts) {
    try { part.boneToAnim = buildBoneMapping(part.skeletonBones, curPack.ap); } catch (e) {}
  }
}

/* 让 animState 指向当前包（换装动作结束后会被 wardrobe 改回待机包，这里兜住） */
function syncAnimState() {
  if (!curPack) return false;
  if (animState.pack !== curPack.ap) {
    animState.pack = curPack.ap;
    animState.decoded = curPack.dec;
    animState.frameCount = curPack.frames;
    animState.playing = false;
    animState._dressActEnd = null;
    remapParts();
  }
  return true;
}

function showFrame(fi) {
  if (!curPack) return;
  const f = Math.max(0, Math.min(curPack.frames - 1, Math.round(fi)));
  player.cur = f;
  syncAnimState();
  applyAnimFrame(f);
  const sl = $('#stFrame'), lb = $('#stFrameLbl');
  if (sl) sl.value = f;
  if (lb) lb.textContent = (f + 1) + '/' + curPack.frames;
}

function tickPlayer() {
  player.raf = 0;
  if (!player.on) return;
  if (animState.playing) { pausePlayer(); return; }   // 换装动作播放中，让位
  const fps = animState.fps || 30;
  const span = Math.max(1, player.end - player.start + 1);
  let f = player.start + Math.floor((performance.now() - player.t0) * fps * player.speed / 1000);
  if (f > player.end) {
    if (player.loop) {
      f = player.start + ((f - player.start) % span);
    } else {
      f = player.end; player.on = false; updatePlayUI();
    }
  }
  showFrame(f);
  if (player.on) player.raf = requestAnimationFrame(tickPlayer);
}

function playRange(start, end, loop) {
  player.start = Math.max(0, start);
  player.end = Math.min(curPack ? curPack.frames - 1 : 0, end);
  if (player.end < player.start) player.end = player.start;
  player.loop = loop !== false;
  player.t0 = performance.now();
  player.on = true;
  if (!player.raf) player.raf = requestAnimationFrame(tickPlayer);
  updatePlayUI();
}

function pausePlayer() {
  player.on = false;
  if (player.raf) cancelAnimationFrame(player.raf);
  player.raf = 0;
  updatePlayUI();
}

function togglePlay() {
  if (!curPack) { ensurePack('CharKidAnimPlayerAct').then(() => playRange(0, curPack.frames - 1, true)).catch(e => toast('动作加载失败', true)); return; }
  if (player.on) pausePlayer();
  else playRange(player.start, player.end || curPack.frames - 1, player.loop);
}

function updatePlayUI() {
  const b = $('#stPlay');
  if (b) { b.textContent = player.on ? '❚❚ 暂停' : '▶ 播放'; b.classList.toggle('is-on', player.on); }
}

/* ============================================================
 * 三、天空背景
 * ============================================================ */
function ensureSky() {
  if (skyMesh) return skyMesh;
  const geo = new THREE.SphereGeometry(46, 32, 20);
  skyUniforms = {
    uTop: { value: new THREE.Color(0x05081a) },
    uMid: { value: new THREE.Color(0x101e3c) },
    uBot: { value: new THREE.Color(0x1d2b4d) },
    uStars: { value: 0 },
    uAurora: { value: 0 },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vPos;
      void main(){
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot;
      uniform float uStars; uniform float uAurora; uniform float uTime;
      varying vec3 vPos;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec3 d = normalize(vPos);
        float h = d.y;
        vec3 col = mix(uBot, uMid, smoothstep(-0.18, 0.22, h));
        col = mix(col, uTop, smoothstep(0.10, 0.80, h));
        if (uStars > 0.001) {
          vec2 sp = vec2(atan(d.z, d.x) * 3.0, asin(clamp(d.y, -1.0, 1.0)) * 6.0);
          vec2 g = sp * 6.0;
          vec2 id = floor(g);
          vec2 f = fract(g) - 0.5;
          float r = h21(id);
          float tw = 0.55 + 0.45 * sin(uTime * 2.0 + r * 44.0);
          float star = smoothstep(0.40, 0.0, length(f)) * step(0.965, r) * tw;
          col += vec3(1.0, 0.97, 0.9) * star * uStars * 1.6 * smoothstep(-0.02, 0.20, h);
        }
        if (uAurora > 0.001) {
          float a = sin(d.x * 9.0 + uTime * 0.22) * 0.5 + sin(d.z * 6.5 - uTime * 0.15) * 0.5;
          float band = smoothstep(-0.06, 0.30, h) * smoothstep(0.92, 0.42, h) * smoothstep(0.15, 1.0, 0.5 + 0.5 * a);
          vec3 ac = mix(vec3(0.16, 0.95, 0.66), vec3(0.45, 0.36, 1.0), 0.5 + 0.5 * sin(uTime * 0.18));
          col += ac * band * uAurora * 0.45;
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  skyMesh = new THREE.Mesh(geo, mat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -1;
  scene.add(skyMesh);
  return skyMesh;
}

function applySky(mode) {
  skyMode = mode;
  const p = SKY_PRESETS[mode] || SKY_PRESETS.none;
  if (mode === 'none') {
    if (skyMesh) skyMesh.visible = false;
    applyEnv(W.envPreset || 'day');
    return;
  }
  const m = ensureSky();
  m.visible = true;
  scene.background = null;
  skyUniforms.uTop.value.setHex(p.top);
  skyUniforms.uMid.value.setHex(p.mid);
  skyUniforms.uBot.value.setHex(p.bot);
  skyUniforms.uStars.value = p.stars || 0;
  skyUniforms.uAurora.value = p.aurora || 0;
  jsave(K.pref, Object.assign(jload(K.pref, {}), { sky: mode }));
}

/* ============================================================
 * 四、相机
 * ============================================================ */
function applyCam(key) {
  const c = CAMS[key];
  if (!c || !camera || !controls) return;
  camKey = key;
  camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
  camera.fov = c.fov;
  camera.updateProjectionMatrix();
  controls.target.set(c.tgt[0], c.tgt[1], c.tgt[2]);
  controls.update();
  jsave(K.pref, Object.assign(jload(K.pref, {}), { cam: key }));
}

/* ============================================================
 * 五、输出：拍照 / 录像
 * ============================================================ */
function canvasSize() {
  const c = dom_canvas();
  return { w: c.clientWidth || 640, h: c.clientHeight || 480 };
}
function dom_canvas() { return $('#canvas'); }

function shootPhoto(scale, transparent) {
  const { w, h } = canvasSize();
  const W0 = Math.round(w * scale), H0 = Math.round(h * scale);
  try {
    if (!transparent) {
      const oldRatio = renderer.getPixelRatio();
      const oldAspect = camera.aspect;
      renderer.setPixelRatio(1);
      renderer.setSize(W0, H0, false);
      if (typeof resizePostFX === 'function') resizePostFX();
      camera.aspect = W0 / H0;
      camera.updateProjectionMatrix();
      renderPostFX();
      const url = renderer.domElement.toDataURL('image/png');
      renderer.setPixelRatio(oldRatio);
      camera.aspect = oldAspect;
      camera.updateProjectionMatrix();
      resizeThree();
      download(url, `sky_${stamp()}.png`);
    } else {
      const r2 = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      r2.setPixelRatio(1);
      r2.setSize(W0, H0, false);
      r2.outputColorSpace = THREE.LinearSRGBColorSpace;
      r2.toneMapping = THREE.NoToneMapping;
      r2.setClearAlpha(0);
      const bg = scene.background, skyVis = skyMesh ? skyMesh.visible : false, gVis = ground ? ground.visible : false;
      const oldAspect = camera.aspect;
      scene.background = null;
      if (skyMesh) skyMesh.visible = false;
      if (ground) ground.visible = false;
      camera.aspect = W0 / H0;
      camera.updateProjectionMatrix();
      r2.render(scene, camera);
      const url = r2.domElement.toDataURL('image/png');
      scene.background = bg;
      if (skyMesh) skyMesh.visible = skyVis;
      if (ground) ground.visible = gVis;
      camera.aspect = oldAspect;
      camera.updateProjectionMatrix();
      r2.dispose();
      try { r2.forceContextLoss(); } catch (e) {}
      download(url, `sky_${stamp()}_透明.png`);
    }
    toast('已导出图片 ' + W0 + '×' + H0);
  } catch (e) {
    toast('导出图片失败：' + (e.message || e), true);
  }
}

function recordVideo(seconds, spin) {
  if (!window.MediaRecorder) { toast('当前浏览器不支持录制', true); return; }
  let stream;
  try { stream = renderer.domElement.captureStream(60); }
  catch (e) { toast('录制启动失败', true); return; }
  const cands = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mime = cands.find(t => MediaRecorder.isTypeSupported(t)) || '';
  let rec;
  try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 12e6 } : undefined); }
  catch (e) { toast('录制启动失败', true); return; }
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onstop = () => {
    const blob = new Blob(chunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    download(url, `sky_${stamp()}.webm`);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('录像已导出（webm）');
  };
  const prevSpin = W.spinning;
  if (spin) { W.spinning = true; if (controls) controls.autoRotate = true; }
  rec.start();
  toast('开始录制 ' + seconds + 's…');
  setTimeout(() => {
    try { rec.stop(); } catch (e) {}
    stream.getTracks().forEach(t => t.stop());
    W.spinning = prevSpin;
    if (controls) controls.autoRotate = prevSpin;
  }, seconds * 1000);
}

/* ============================================================
 * 六、搭配 / 收藏
 * ============================================================ */
function itemByName(slotKey, name) {
  const slot = W.data && W.data.slots.find(s => s.key === slotKey);
  if (!slot) return null;
  return slot.items.find(it => it.name === name) || null;
}

function snapshot() {
  const out = {};
  for (const k in W.worn) { if (W.worn[k] && W.worn[k].name) out[k] = W.worn[k].name; }
  return out;
}

function savePreset(name) {
  const list = jload(K.preset, []);
  list.unshift({ name: name || ('搭配 ' + new Date().toLocaleTimeString()), slots: snapshot(), env: W.envPreset, sky: skyMode, at: Date.now() });
  jsave(K.preset, list.slice(0, 60));
  toast('搭配已保存');
  renderCard();
}

function applyPreset(p) {
  if (!W.data || !p.slots) return;
  const next = {};
  for (const slotKey in p.slots) {
    const it = itemByName(slotKey, p.slots[slotKey]);
    if (it) next[slotKey] = it;
  }
  if (!next.body) { const d = findDefaultItem('body'); if (d) next.body = d; }
  W.worn = next;
  if (p.env && ENV_PRESETS[p.env]) applyEnv(p.env);
  if (p.sky) applySky(p.sky);
  renderGrid();
  renderWornList();
  buildOutfit();
  toast('已套用搭配');
}

function randomOutfit() {
  if (!W.data) return;
  for (const slot of W.data.slots) {
    if (slot.key === 'body') continue;
    const pool = slot.items.filter(it => !it.none);
    if (!pool.length) continue;
    if (Math.random() < 0.25) { delete W.worn[slot.key]; continue; }
    W.worn[slot.key] = pool[Math.floor(Math.random() * pool.length)];
  }
  renderGrid();
  renderWornList();
  buildOutfit();
  playSFX('cloth_3_' + (1 + Math.floor(Math.random() * 4)));
  toast('随机一套');
}

function bareOutfit() {
  W.worn = {};
  const d = findDefaultItem('body');
  if (d) W.worn.body = d;
  renderGrid(); renderWornList(); buildOutfit();
}

function favSet() { return new Set(jload(K.fav, [])); }
function isFav(name) { return favSet().has(name); }
function toggleFav(name) {
  const s = favSet();
  if (s.has(name)) s.delete(name); else s.add(name);
  jsave(K.fav, Array.from(s));
  decorateGrid();
}

function decorateGrid() {
  const grid = $('.wiki-icon-grid');
  if (!grid) return;
  const favs = favSet();
  grid.querySelectorAll('.wiki-icon-btn').forEach(btn => {
    const name = btn.dataset.name;
    let star = btn.querySelector('.st-fav');
    if (!star) {
      star = el('span', 'st-fav', '★');
      star.title = '收藏';
      star.addEventListener('click', ev => {
        ev.stopPropagation(); ev.preventDefault();
        toggleFav(name);
      });
      btn.appendChild(star);
    }
    star.classList.toggle('is-on', favs.has(name));
  });
}

/* ============================================================
 * 七、面板 UI
 * ============================================================ */
let cardPanel = null;

const PANELS = {
  anim: { title: '动作库', icon: '▶', build: buildAnimPanel },
  scene: { title: '场景与光影', icon: '☁', build: buildScenePanel },
  cam: { title: '相机机位', icon: '◎', build: buildCamPanel },
  out: { title: '输出', icon: '⬇', build: buildOutPanel },
  mix: { title: '搭配与收藏', icon: '✦', build: buildMixPanel },
  help: { title: '快捷键 / 说明', icon: '?', build: buildHelpPanel },
};

function buildRail() {
  const rail = el('div', 'st-rail'); rail.id = 'stRail';
  for (const key in PANELS) {
    const b = el('button', 'st-rail-btn', `<b>${PANELS[key].icon}</b><span>${PANELS[key].title.slice(0, 2)}</span>`);
    b.dataset.panel = key;
    b.title = PANELS[key].title;
    b.addEventListener('click', () => openPanel(key));
    rail.appendChild(b);
  }
  const host = $('.wiki-cosm-viewport') || document.body;
  host.appendChild(rail);

  const card = el('div', 'st-card');
  card.id = 'stCard';
  card.hidden = true;
  card.innerHTML = '<div class="st-card-head"><span id="stCardTitle"></span><button class="st-x" id="stCardClose">×</button></div><div class="st-body" id="stCardBody"></div>';
  host.appendChild(card);
  card.querySelector('#stCardClose').addEventListener('click', closePanel);
}

function openPanel(key) {
  const card = $('#stCard');
  if (!card) return;
  if (cardPanel === key && !card.hidden) { closePanel(); return; }
  cardPanel = key;
  card.hidden = false;
  $('#stCardTitle').textContent = PANELS[key].title;
  document.querySelectorAll('.st-rail-btn').forEach(b => b.classList.toggle('is-active', b.dataset.panel === key));
  renderCard();
  /* 动作面板首次打开时按需解码动作包 */
  if (key === 'anim' && !curPack) {
    toast('正在解码动作包…');
    ensurePack('CharKidAnimPlayerAct')
      .then(() => { if (cardPanel === 'anim') renderCard(); showFrame(0); })
      .catch(e => toast('动作包解码失败：' + (e.message || e), true));
  }
}
function closePanel() {
  const card = $('#stCard');
  if (card) card.hidden = true;
  cardPanel = null;
  document.querySelectorAll('.st-rail-btn').forEach(b => b.classList.remove('is-active'));
}
function renderCard() {
  if (!cardPanel) return;
  const body = $('#stCardBody');
  if (!body) return;
  body.innerHTML = '';
  PANELS[cardPanel].build(body);
}

/* ---- 动作面板 ---- */
function buildAnimPanel(root) {
  const rowPack = el('div', 'st-row');
  rowPack.innerHTML = '<label>动画包</label>';
  const sel = el('select');
  sel.id = 'stPack';
  sel.innerHTML = PACKS.map(p => `<option value="${p.id}">${p.label}</option>`).join('');
  sel.value = curPack ? curPack.id : PACKS[0].id;
  sel.addEventListener('change', async () => {
    try {
      toast('解码动画包…');
      await ensurePack(sel.value);
      showFrame(0);
      player.start = 0; player.end = curPack.frames - 1;
      buildAnimSegs();
      renderCard();
      toast('已载入 ' + curPack.frames + ' 帧');
    } catch (e) { toast('动画包载入失败', true); }
  });
  rowPack.appendChild(sel);
  root.appendChild(rowPack);

  const rowBtn = el('div', 'st-row');
  const bPlay = el('button', 'st-btn', '▶ 播放'); bPlay.id = 'stPlay';
  bPlay.classList.toggle('is-on', player.on);
  bPlay.addEventListener('click', togglePlay);
  const bPrev = el('button', 'st-btn', '◀ 帧');
  bPrev.addEventListener('click', () => { pausePlayer(); showFrame(player.cur - 1); });
  const bNext = el('button', 'st-btn', '帧 ▶');
  bNext.addEventListener('click', () => { pausePlayer(); showFrame(player.cur + 1); });
  rowBtn.appendChild(bPlay); rowBtn.appendChild(bPrev); rowBtn.appendChild(bNext);
  root.appendChild(rowBtn);

  const rowFrame = el('div', 'st-row');
  rowFrame.innerHTML = '<label>帧</label>';
  const sl = el('input'); sl.type = 'range'; sl.id = 'stFrame';
  sl.min = 0; sl.max = (curPack ? curPack.frames - 1 : 0); sl.value = player.cur;
  sl.addEventListener('input', () => { pausePlayer(); showFrame(Number(sl.value)); });
  const lb = el('span', 'st-val', (player.cur + 1) + '/' + (curPack ? curPack.frames : 1));
  lb.id = 'stFrameLbl';
  rowFrame.appendChild(sl); rowFrame.appendChild(lb);
  root.appendChild(rowFrame);

  const rowSpd = el('div', 'st-row');
  rowSpd.innerHTML = '<label>速度</label>';
  const sp = el('input'); sp.type = 'range'; sp.min = 0.25; sp.max = 2; sp.step = 0.05; sp.value = player.speed;
  const spLb = el('span', 'st-val', player.speed.toFixed(2) + '×');
  sp.addEventListener('input', () => {
    player.speed = Number(sp.value);
    spLb.textContent = player.speed.toFixed(2) + '×';
    if (player.on) player.t0 = performance.now() - (player.cur - player.start) * 1000 / ((animState.fps || 30) * player.speed);
  });
  rowSpd.appendChild(sp); rowSpd.appendChild(spLb);
  root.appendChild(rowSpd);

  const rowLoop = el('div', 'st-row');
  const chk = el('label', '', '<input type="checkbox" id="stLoop"' + (player.loop ? ' checked' : '') + '> 循环播放');
  chk.style.cssText = 'width:auto;font-size:11px;color:rgba(232,226,208,.7);display:flex;align-items:center;gap:6px';
  chk.querySelector('input').addEventListener('change', e => { player.loop = e.target.checked; });
  rowLoop.appendChild(chk);
  root.appendChild(rowLoop);

  const sub = el('div', 'st-sub', '动作段（按运动能量自动切分）');
  root.appendChild(sub);
  const segWrap = el('div', 'st-segs');
  segWrap.id = 'stSegs';
  root.appendChild(segWrap);
  buildAnimSegs();

  const hint = el('div', 'st-hint', '提示：换装后 wardrobe 会切回待机包，点任意段即可重新接管。空格键播放/暂停。');
  root.appendChild(hint);
}

function buildAnimSegs() {
  const wrap = $('#stSegs');
  if (!wrap) return;
  wrap.innerHTML = '';
  const id = curPack ? curPack.id : PACKS[0].id;
  const pack = SEGS && SEGS.packs ? SEGS.packs[id] : null;
  if (!pack || !pack.segs || !pack.segs.length) {
    wrap.innerHTML = '<div class="st-hint" style="grid-column:1/-1">载入动画包后显示分段</div>';
    return;
  }
  pack.segs.forEach((s, i) => {
    const start = s[0], len = s[1];
    const b = el('button', 'st-seg', String(i + 1).padStart(2, '0'));
    b.title = `第 ${i + 1} 段 · 帧 ${start}–${start + len - 1}（${(len / 30).toFixed(2)}s）`;
    b.addEventListener('click', async () => {
      try {
        if (!curPack || curPack.id !== id) await ensurePack(id);
        wrap.querySelectorAll('.st-seg').forEach(x => x.classList.remove('is-on'));
        b.classList.add('is-on');
        playRange(start, start + len - 1, true);
      } catch (e) { toast('播放失败', true); }
    });
    wrap.appendChild(b);
  });
}

/* ---- 场景面板 ---- */
function buildScenePanel(root) {
  const rowSky = el('div', 'st-row');
  rowSky.innerHTML = '<label>天空</label>';
  const sel = el('select');
  for (const k in SKY_PRESETS) {
    const o = el('option', '', SKY_PRESETS[k].label); o.value = k;
    if (k === skyMode) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener('change', () => { applySky(sel.value); });
  rowSky.appendChild(sel);
  root.appendChild(rowSky);

  root.appendChild(el('div', 'st-sub', '环境光照'));
  const rowEnv = el('div', 'st-grid4');
  ENV_ORDER.forEach(k => {
    const b = el('button', 'st-btn' + (W.envPreset === k ? ' is-on' : ''), ENV_PRESETS[k].label);
    b.addEventListener('click', () => { applyEnv(k); if (skyMode !== 'none') scene.background = null; renderCard(); });
    rowEnv.appendChild(b);
  });
  root.appendChild(rowEnv);

  root.appendChild(el('div', 'st-sub', '画面'));
  const rowGround = el('div', 'st-row');
  const g = el('label', '', '<input type="checkbox" id="stGround"' + (ground && ground.visible ? ' checked' : '') + '> 显示地面阴影');
  g.style.cssText = 'width:auto;font-size:11px;color:rgba(232,226,208,.7);display:flex;align-items:center;gap:6px';
  g.querySelector('input').addEventListener('change', e => { if (ground) ground.visible = e.target.checked; });
  rowGround.appendChild(g);
  root.appendChild(rowGround);

  const mkRange = (label, min, max, step, val, fmt, onchange) => {
    const row = el('div', 'st-row');
    row.innerHTML = `<label>${label}</label>`;
    const inp = el('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = val;
    const lb = el('span', 'st-val', fmt(val));
    inp.addEventListener('input', () => { const v = Number(inp.value); lb.textContent = fmt(v); onchange(v); });
    row.appendChild(inp); row.appendChild(lb);
    root.appendChild(row);
  };
  if (postFX) {
    mkRange('辉光强度', 0, 4, 0.05, postFX.strength, v => v.toFixed(2), v => { postFX.strength = v; });
    mkRange('辉光阈值', 0.3, 1.5, 0.01, postFX.threshold, v => v.toFixed(2), v => { postFX.threshold = v; });
  }
  if (shadowLight) {
    mkRange('主光强度', 0, 4, 0.05, shadowLight.intensity, v => v.toFixed(2), v => { shadowLight.intensity = v; });
  }
}

/* ---- 相机面板 ---- */
function buildCamPanel(root) {
  const grid = el('div', 'st-grid3');
  for (const k in CAMS) {
    const b = el('button', 'st-btn' + (camKey === k ? ' is-on' : ''), CAMS[k].label);
    b.addEventListener('click', () => { applyCam(k); renderCard(); });
    grid.appendChild(b);
  }
  root.appendChild(grid);

  root.appendChild(el('div', 'st-sub', '视角'));
  const mkRange = (label, min, max, step, val, fmt, onchange) => {
    const row = el('div', 'st-row');
    row.innerHTML = `<label>${label}</label>`;
    const inp = el('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = val;
    const lb = el('span', 'st-val', fmt(val));
    inp.addEventListener('input', () => { const v = Number(inp.value); lb.textContent = fmt(v); onchange(v); });
    row.appendChild(inp); row.appendChild(lb);
    root.appendChild(row);
  };
  if (camera) {
    mkRange('视野 FOV', 15, 75, 1, camera.fov, v => v.toFixed(0) + '°', v => { camera.fov = v; camera.updateProjectionMatrix(); });
    mkRange('高度', -0.2, 1.6, 0.02, controls ? controls.target.y : 0.45, v => v.toFixed(2), v => {
      if (!controls) return;
      const dy = v - controls.target.y;
      controls.target.y = v;
      camera.position.y += dy;
      controls.update();
    });
  }
  const rowSpin = el('div', 'st-row');
  const bSpin = el('button', 'st-btn' + (W.spinning ? ' is-on' : ''), '自动旋转');
  bSpin.addEventListener('click', () => {
    W.spinning = !W.spinning;
    if (controls) controls.autoRotate = W.spinning;
    bSpin.classList.toggle('is-on', W.spinning);
  });
  rowSpin.appendChild(bSpin);
  root.appendChild(rowSpin);
}

/* ---- 输出面板 ---- */
function buildOutPanel(root) {
  root.appendChild(el('div', 'st-sub', '拍照'));
  const rowScale = el('div', 'st-row');
  rowScale.innerHTML = '<label>分辨率</label>';
  const selScale = el('select');
  [['1', '1× 屏幕'], ['2', '2× 高清'], ['3', '3× 超清'], ['4', '4× 印刷']].forEach(([v, t]) => {
    const o = el('option', '', t); o.value = v; selScale.appendChild(o);
  });
  selScale.value = '2';
  rowScale.appendChild(selScale);
  root.appendChild(rowScale);

  const rowPhoto = el('div', 'st-row');
  const bShot = el('button', 'st-btn', '拍摄 PNG');
  bShot.addEventListener('click', () => shootPhoto(Number(selScale.value), false));
  const bShotT = el('button', 'st-btn', '透明底');
  bShotT.title = '导出无背景 PNG（不含阴影与天空）';
  bShotT.addEventListener('click', () => shootPhoto(Number(selScale.value), true));
  rowPhoto.appendChild(bShot); rowPhoto.appendChild(bShotT);
  root.appendChild(rowPhoto);

  root.appendChild(el('div', 'st-sub', '录像'));
  const rowDur = el('div', 'st-row');
  rowDur.innerHTML = '<label>时长</label>';
  const selDur = el('select');
  [['5', '5 秒'], ['8', '8 秒'], ['12', '12 秒'], ['20', '20 秒']].forEach(([v, t]) => {
    const o = el('option', '', t); o.value = v; selDur.appendChild(o);
  });
  selDur.value = '8';
  rowDur.appendChild(selDur);
  root.appendChild(rowDur);

  const rowRec = el('div', 'st-row');
  const bRec = el('button', 'st-btn', '录制 WebM');
  bRec.addEventListener('click', () => recordVideo(Number(selDur.value), true));
  rowRec.appendChild(bRec);
  root.appendChild(rowRec);

  root.appendChild(el('div', 'st-sub', '模型导出'));
  const rowExp = el('div', 'st-grid3');
  const bind = (btn, fn) => btn.addEventListener('click', () => { btn.disabled = true; fn().finally(() => { btn.disabled = false; }); });
  const bObj = el('button', 'st-btn', 'OBJ'); bind(bObj, exportOBJ);
  const bGlb = el('button', 'st-btn', 'GLB'); bind(bGlb, exportGLBSkinned);
  const bPmx = el('button', 'st-btn', 'PMX'); bind(bPmx, exportPMX);
  rowExp.appendChild(bObj); rowExp.appendChild(bGlb); rowExp.appendChild(bPmx);
  root.appendChild(rowExp);

  root.appendChild(el('div', 'st-hint', '拍照使用当前光照与后处理；透明底会关闭天空/地面，仅保留角色。'));
}

/* ---- 搭配面板 ---- */
function buildMixPanel(root) {
  const rowRand = el('div', 'st-row');
  const bRand = el('button', 'st-btn', '🎲 随机一套');
  bRand.addEventListener('click', randomOutfit);
  const bBare = el('button', 'st-btn', '清空穿搭');
  bBare.addEventListener('click', bareOutfit);
  rowRand.appendChild(bRand); rowRand.appendChild(bBare);
  root.appendChild(rowRand);

  const rowFav = el('div', 'st-row');
  const bFav = el('button', 'st-btn' + (W._favOnly ? ' is-on' : ''), '★ 只看收藏');
  bFav.addEventListener('click', () => { W._favOnly = !W._favOnly; renderGrid(); renderCard(); });
  rowFav.appendChild(bFav);
  root.appendChild(rowFav);

  root.appendChild(el('div', 'st-sub', '保存当前搭配'));
  const rowSave = el('div', 'st-row');
  const inp = el('input'); inp.type = 'text'; inp.placeholder = '命名，例如「星夜斗篷」';
  const bSave = el('button', 'st-btn', '保存');
  bSave.style.flex = '0 0 52px';
  bSave.addEventListener('click', () => savePreset(inp.value.trim()));
  rowSave.appendChild(inp); rowSave.appendChild(bSave);
  root.appendChild(rowSave);

  const list = jload(K.preset, []);
  const wrap = el('div', 'st-list');
  if (!list.length) wrap.appendChild(el('div', 'st-hint', '还没有保存的搭配'));
  list.forEach((p, i) => {
    const li = el('div', 'st-li');
    const sp = el('span', '', p.name || ('搭配 ' + (i + 1)));
    sp.title = p.name || '';
    sp.style.cursor = 'pointer';
    sp.addEventListener('click', () => applyPreset(p));
    const del = el('button', '', '删除');
    del.addEventListener('click', () => {
      const l = jload(K.preset, []); l.splice(i, 1); jsave(K.preset, l); renderCard();
    });
    li.appendChild(sp); li.appendChild(del);
    wrap.appendChild(li);
  });
  root.appendChild(wrap);

  const rowIO = el('div', 'st-row');
  const bExp = el('button', 'st-btn', '导出 JSON');
  bExp.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ presets: jload(K.preset, []), favs: jload(K.fav, []) }, null, 1)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    download(url, 'sky_presets.json');
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  });
  const bImp = el('button', 'st-btn', '导入 JSON');
  bImp.addEventListener('click', () => {
    const f = document.createElement('input');
    f.type = 'file'; f.accept = '.json,application/json';
    f.addEventListener('change', () => {
      const file = f.files && f.files[0];
      if (!file) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const d = JSON.parse(rd.result);
          if (d.presets) jsave(K.preset, d.presets);
          if (d.favs) jsave(K.fav, d.favs);
          toast('已导入');
          renderCard(); renderGrid();
        } catch (e) { toast('JSON 解析失败', true); }
      };
      rd.readAsText(file, 'utf-8');
    });
    f.click();
  });
  rowIO.appendChild(bExp); rowIO.appendChild(bImp);
  root.appendChild(rowIO);

  const rowSfx = el('div', 'st-row');
  const bSfx = el('button', 'st-btn' + (SFX.on ? ' is-on' : ''), '音效');
  bSfx.addEventListener('click', () => { SFX.on = !SFX.on; bSfx.classList.toggle('is-on', SFX.on); });
  rowSfx.appendChild(bSfx);
  root.appendChild(rowSfx);

  root.appendChild(el('div', 'st-hint', '搭配与收藏保存在浏览器本地（localStorage），换浏览器需用 JSON 导出迁移。'));
}

/* ---- 帮助 ---- */
function buildHelpPanel(root) {
  const rows = [
    ['空格', '播放 / 暂停动作'],
    ['← →', '上一帧 / 下一帧'],
    ['R', '随机一套搭配'],
    ['P', '拍照 PNG（2×）'],
    ['C', '切换机位'],
    ['1 2 3 4', '黎明 / 白天 / 午后 / 夜晚'],
    ['F', '只看收藏'],
    ['H', '打开 / 关闭帮助'],
    ['Esc', '关闭面板'],
  ];
  const t = el('div');
  t.innerHTML = rows.map(([k, v]) => `<div class="st-row" style="margin-bottom:5px"><span style="width:60px;font-size:11px;color:#e0c39d">${k}</span><span style="font-size:11px;color:rgba(232,226,208,.72)">${v}</span></div>`).join('');
  root.appendChild(t);
  root.appendChild(el('div', 'st-sub', '数据来源'));
  root.appendChild(el('div', 'st-hint', '模型 1029 个 .mesh、物品 1335 件、动画 4 包（101 个动作段）全部本地打包，页面不访问任何外部服务器。'));
  root.appendChild(el('div', 'st-sub', '关于动作段'));
  root.appendChild(el('div', 'st-hint', '动作段由「逐帧运动能量」自动切分：能量高于阈值的连续帧归为一段，间隔 <8 帧合并。个别段可能是过渡动作，用帧滑块微调即可。'));
}

/* ============================================================
 * 八、音效开关（接管 wardrobe 的 playSFX）
 * ============================================================ */
const SFX = { on: jload(K.pref, {}).sfx !== false };
const _playSFX0 = playSFX;
playSFX = function (name) { if (!SFX.on) return; return _playSFX0.apply(null, arguments); };

/* ============================================================
 * 九、与 wardrobe 的挂钩
 * ============================================================ */
/* 网格重绘后加收藏星标 */
const _renderGrid0 = renderGrid;
renderGrid = function () {
  const r = _renderGrid0.apply(null, arguments);
  decorateGrid();
  return r;
};

/* 只看收藏过滤 */
const _currentSlotItems0 = currentSlotItems;
currentSlotItems = function () {
  const list = _currentSlotItems0.apply(null, arguments);
  if (!W._favOnly) return list;
  const f = favSet();
  return list.filter(it => f.has(it.name));
};

/* 重建角色后恢复动作包映射 */
const _buildOutfit0 = buildOutfit;
buildOutfit = async function () {
  const r = await _buildOutfit0.apply(null, arguments);
  if (curPack) { remapParts(); showFrame(player.cur); }
  return r;
};

/* 自动记住当前穿搭（数据加载完成且初次恢复之后才启用，避免覆盖旧存档） */
let _lastWorn = '';
let autosaveOn = false;
setInterval(() => {
  if (!autosaveOn) return;
  const s = JSON.stringify(snapshot());
  if (s !== _lastWorn) { _lastWorn = s; jsave(K.worn, snapshot()); }
}, 1200);

function restoreWorn() {
  const saved = jload(K.worn, null);
  if (!saved || !Object.keys(saved).length) return false;
  const next = {};
  for (const k in saved) { const it = itemByName(k, saved[k]); if (it) next[k] = it; }
  if (!next.body) return false;
  W.worn = next;
  renderGrid(); renderWornList(); buildOutfit();
  return true;
}

/* ============================================================
 * 十、快捷键
 * ============================================================ */
window.addEventListener('keydown', e => {
  const t = e.target;
  if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  const k = e.key.toLowerCase();
  if (e.key === ' ') { e.preventDefault(); togglePlay(); return; }
  if (e.key === 'Escape') { closePanel(); return; }
  if (e.key === 'ArrowLeft') { pausePlayer(); showFrame(player.cur - 1); return; }
  if (e.key === 'ArrowRight') { pausePlayer(); showFrame(player.cur + 1); return; }
  if (k === 'r') { randomOutfit(); return; }
  if (k === 'p') { shootPhoto(2, false); return; }
  if (k === 'c') {
    const keys = Object.keys(CAMS);
    applyCam(keys[(keys.indexOf(camKey) + 1) % keys.length]);
    return;
  }
  if (k === 'f') { W._favOnly = !W._favOnly; renderGrid(); if (cardPanel === 'mix') renderCard(); toast(W._favOnly ? '只看收藏' : '显示全部'); return; }
  if (k === 'h') { openPanel('help'); return; }
  if ('1234'.includes(k) && k.length === 1) { applyEnv(ENV_ORDER[Number(k) - 1]); return; }
});

/* ============================================================
 * 十一、启动
 * ============================================================ */
function boot() {
  /* 样式 */
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);

  /* 恢复「背饰 / 道具」分类（421 件，数据里一直存在） */
  if (!CAT_ORDER.some(c => c.id === 'prop')) {
    CAT_ORDER.push({ id: 'prop', icon: 'UiOutfitPropAnniversary3DClapboard', iconFile: 'UiOutfitPropAnniversary3DGlasses_100.png', label: '背饰' });
    if (window.W && W.data) buildCatBar();
  }

  buildRail();

  /* 分段数据 + 偏好恢复 */
  fetch('data/animsegments.json').then(r => r.ok ? r.json() : null).then(j => { SEGS = j; }).catch(() => {});

  const pref = jload(K.pref, {});
  if (pref.cam && CAMS[pref.cam]) setTimeout(() => applyCam(pref.cam), 300);
  if (pref.sky && SKY_PRESETS[pref.sky] && pref.sky !== 'none') setTimeout(() => applySky(pref.sky), 500);

  /* 等数据加载完成后恢复穿搭 */
  let tries = 0;
  const iv = setInterval(() => {
    if (W.data) {
      clearInterval(iv);
      setTimeout(() => { try { restoreWorn(); } catch (e) {} }, 400);
      setTimeout(() => { autosaveOn = true; _lastWorn = JSON.stringify(snapshot()); }, 1600);
    } else if (++tries > 60) { clearInterval(iv); }
  }, 300);

  /* 天空动画时间 */
  const skyTick = () => {
    if (skyUniforms && skyMesh && skyMesh.visible) skyUniforms.uTime.value = performance.now() / 1000;
    requestAnimationFrame(skyTick);
  };
  requestAnimationFrame(skyTick);

  window.__studio = { openPanel, applySky, applyCam, shootPhoto, recordVideo, randomOutfit, ensurePack, playRange, pausePlayer };

  /* 深链接：#anim / #scene / #cam / #out / #mix / #help 直接打开对应面板 */
  const h = (location.hash || '').replace('#', '').trim();
  if (PANELS[h]) setTimeout(() => openPanel(h), 700);

  console.log('[STUDIO] ready');
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

})();