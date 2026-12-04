// 1.19.0 誘導電動機の 3D 組み立て図（three.js r128。設計画面・見る画面の「3D」タブで動的読み込み）
// 見た目の目安で、実際の寸法ではない。開いたときだけ three.min.js を読み込み、閉じるときにすべて破棄する。
import { MACH_COND, MACH_SIZES, MACH_START } from './gridconsult.js';

export const THREE_SRC = './vendor/three/three.min.js';
export const NO_3D_MSG = '3D を表示できない（この端末では WebGL が使えない）';

let loadPromise = null;

// three.js r128 を動的に読み込む（2 回目以降は読み込み済みを使う）
export function loadThree(src = THREE_SRC) {
  if (globalThis.THREE) return Promise.resolve(globalThis.THREE);
  if (typeof document === 'undefined') return Promise.reject(new Error('no DOM'));
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => {
      if (globalThis.THREE) resolve(globalThis.THREE);
      else {
        loadPromise = null;
        reject(new Error('THREE global missing'));
      }
    };
    s.onerror = () => {
      loadPromise = null;
      s.remove();
      reject(new Error('Failed to load three.min.js'));
    };
    document.head.appendChild(s);
  });
  return loadPromise;
}

export function canUseWebGL() {
  if (typeof document === 'undefined') return false;
  let cv = null;
  try {
    cv = document.createElement('canvas');
    const gl = cv.getContext('webgl') || cv.getContext('experimental-webgl');
    if (!gl) return false;
    gl.getExtension?.('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  } finally {
    cv?.remove?.();
  }
}

export function renderNo3dFallback(box, msg = NO_3D_MSG) {
  if (!box) return;
  const esc = String(msg).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  box.innerHTML = `<p class="gc-no3d">${esc}</p>`;
}

const disposeObject3D = (root) => {
  if (!root) return;
  root.traverse((obj) => {
    obj.geometry?.dispose?.();
    const mat = obj.material;
    if (Array.isArray(mat)) mat.forEach((m) => m?.dispose?.());
    else mat?.dispose?.();
  });
  root.clear?.();
};

const noopHandle = { ok: false, rebuild() {}, render() {}, zoom() {}, toggleExplode() {}, resetView() {}, dispose() {} };

// box（ツールボタン・新規部品バナーを中に含む枠）に 3D を描画し、操作・破棄のハンドルを返す
export async function mountMotor3D({
  box,
  partsEl = null,
  newEl = null,
  getDesign,
  getRpm = () => 1440,
  getColor = (n) => (typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement).getPropertyValue(n).trim() : ''),
  loader = loadThree,
  webglCheck = canUseWebGL,
} = {}) {
  if (!box) return noopHandle;
  let THREE = null;
  try {
    THREE = await loader();
  } catch {
    renderNo3dFallback(box);
    return noopHandle;
  }
  if (!box.isConnected || !webglCheck() || !THREE?.WebGLRenderer) {
    renderNo3dFallback(box);
    return noopHandle;
  }

  let W = Math.max(120, box.clientWidth || 320);
  let H = Math.max(120, box.clientHeight || 190);
  let R;
  try {
    R = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    renderNo3dFallback(box);
    return noopHandle;
  }
  R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  R.setSize(W, H);
  box.prepend(R.domElement);

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, W / H, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 0.9));
  const dl = new THREE.DirectionalLight(0xffffff, 0.8);
  dl.position.set(3, 5, 4);
  scene.add(dl);
  const root = new THREE.Group();
  scene.add(root);

  const V3 = {
    ok: true,
    disposed: false,
    zoom: 1,
    parts: {},
    anim: [],
    explode: 0,
    explodeTo: 0,
    yaw: -0.6,
    pitch: 0.35,
    visible: true,
    last: 0,
    rotor: 0,
    spin: null,
    nt: 0,
  };

  const clampZ = (z) => Math.max(0.45, Math.min(1.8, z));
  const col = (n, fb) => {
    try {
      return new THREE.Color(getColor(n) || fb);
    } catch {
      return new THREE.Color(fb);
    }
  };
  const M3 = (c, o = {}) =>
    new THREE.MeshStandardMaterial({
      color: c,
      metalness: o.m ?? 0.3,
      roughness: o.r ?? 0.55,
      transparent: o.op != null,
      opacity: o.op ?? 1,
      side: o.ds ? THREE.DoubleSide : THREE.FrontSide,
      depthWrite: o.op == null,
    });
  function ringMesh(rOut, rIn, len, mat) {
    const s = new THREE.Shape();
    s.absarc(0, 0, rOut, 0, Math.PI * 2, false);
    const h = new THREE.Path();
    h.absarc(0, 0, rIn, 0, Math.PI * 2, true);
    s.holes.push(h);
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 40 });
    g.translate(0, 0, -len / 2);
    g.rotateY(Math.PI / 2);
    return new THREE.Mesh(g, mat);
  }
  const cylX = (r, len, mat, seg = 32) => {
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    g.rotateZ(Math.PI / 2);
    return new THREE.Mesh(g, mat);
  };
  function part(key, name, obj, ex) {
    obj.userData = { key, name, ex: ex || new THREE.Vector3() };
    return obj;
  }

  function build3d(first = false) {
    if (V3.disposed) return;
    const old = V3.parts;
    disposeObject3D(root);
    const D = getDesign();
    const P = D.P || 4;
    const cond = D.cond || 'cu';
    const st = D.start || 'dol';
    const kw = MACH_SIZES[D.size]?.kw || 5.5;
    const sc = Math.cbrt(kw / 5.5);
    const steel = 0x8a96a3;
    const frameC = 0x5c6b78;
    const condC = cond === 'cu' ? 0xb8733a : 0xc9ced4;
    const g = {};

    const motor = new THREE.Group();
    motor.scale.setScalar(sc);
    root.add(motor);

    // フレーム（放熱ひれ・端子箱・半透明）
    const fr = new THREE.Group();
    fr.add(cylX(1.0, 1.7, M3(frameC, { op: 0.22, ds: true }), 48));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.03), M3(frameC, { op: 0.35 }));
      fin.position.set(0, Math.cos(a) * 1.04, Math.sin(a) * 1.04);
      fin.rotation.x = -a;
      fr.add(fin);
    }
    const tb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.36), M3(frameC, { m: 0.2 }));
    tb.position.set(0.1, 1.12, 0);
    fr.add(tb);
    g.frame = part('frame', 'フレーム（放熱ひれ）・端子箱', fr, new THREE.Vector3(0, 1.6, 0));

    // 固定子の鉄心（ケイ素鋼板）
    g.core = part('core', '固定子の鉄心（ケイ素鋼板）', ringMesh(0.9, 0.64, 1.1, M3(steel, { m: 0.5, r: 0.4 })), new THREE.Vector3(0, 0, 0.001));

    // 三相巻線（極数でコイルの組数、CSS 変数で相の色）
    const wg = new THREE.Group();
    const phC = [col('--mpa', '#c8372d'), col('--mpb', '#1e8a4c'), col('--mpc', '#2f6fdf')];
    const pp = P / 2;
    const pitch = Math.PI / pp;
    for (let p = 0; p < pp; p++) {
      for (let ph = 0; ph < 3; ph++) {
        const a0 = (ph * 2 * Math.PI) / 3 / pp + p * ((2 * Math.PI) / pp);
        const mat = M3(phC[ph], { m: 0.2, r: 0.6 });
        for (const a of [a0, a0 + pitch]) {
          const rod = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.05), mat);
          rod.position.set(0, Math.cos(a) * 0.7, Math.sin(a) * 0.7);
          wg.add(rod);
        }
        for (const x of [-0.6, 0.6]) {
          const end = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.03, 6, 20, pitch), mat);
          end.rotation.y = Math.PI / 2;
          end.rotation.z = Math.PI / 2 - a0 - pitch;
          end.position.x = x + (x > 0 ? 0.02 : -0.02) * ph;
          wg.add(end);
        }
      }
    }
    g.wind = part('wind', `三相巻線（${P} 極：${3 * pp} 組のコイル）`, wg, new THREE.Vector3(0, 0, 0));

    // かご形回転子・軸・軸受・冷却ファン
    const rot = new THREE.Group();
    rot.add(cylX(0.58, 1.1, M3(steel, { m: 0.5, r: 0.45 }), 40));
    const cm = M3(condC, { m: 0.7, r: 0.35 });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.07, 0.07), cm);
      b.position.set(0, Math.cos(a) * 0.53, Math.sin(a) * 0.53);
      b.rotation.x = -a;
      rot.add(b);
    }
    for (const x of [-0.62, 0.62]) {
      const er = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.06, 8, 32), cm);
      er.rotation.y = Math.PI / 2;
      er.position.x = x;
      rot.add(er);
    }
    g.rotor = part('rotor', `かご形回転子（${MACH_COND[cond].name}の導体と端絡環）`, rot, new THREE.Vector3(-2.6, 0, 0));

    const shaft = new THREE.Group();
    shaft.add(cylX(0.08, 2.9, M3(0xb0b6bc, { m: 0.8, r: 0.25 })));
    for (const x of [-0.9, 0.9]) {
      const br = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.05, 8, 20), M3(0x6d757d, { m: 0.6 }));
      br.rotation.y = Math.PI / 2;
      br.position.x = x;
      shaft.add(br);
    }
    g.shaft = part('shaft', '軸・軸受', shaft, new THREE.Vector3(-2.6, 0, 0));

    const fan = new THREE.Group();
    fan.add(cylX(0.14, 0.12, M3(0x777f87)));
    for (let i = 0; i < 7; i++) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.16), M3(0x8d959c));
      bl.position.y = 0.31;
      const hub = new THREE.Group();
      hub.add(bl);
      hub.rotation.x = (i / 7) * Math.PI * 2;
      fan.add(hub);
    }
    fan.position.x = -1.15;
    g.fan = part('fan', '冷却ファン', fan, new THREE.Vector3(-3.4, 0, 0));

    ['frame', 'core', 'wind'].forEach((k) => motor.add(g[k]));
    const spin = new THREE.Group();
    spin.add(g.rotor, g.shaft, g.fan);
    motor.add(spin);
    V3.spin = spin;

    // ポンプ（負荷側）
    const pump = new THREE.Group();
    pump.add(cylX(0.55, 0.36, M3(0x3f6f9a, { m: 0.35 }), 32));
    const out = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.6, 16), M3(0x3f6f9a));
    out.position.set(0, 0.55, 0);
    pump.add(out);
    const inl = cylX(0.16, 0.4, M3(0x3f6f9a), 16);
    inl.position.x = 0.36;
    pump.add(inl);
    pump.position.x = 1.95 * sc;
    root.add(part('pump', '送水ポンプ（負荷）', pump, new THREE.Vector3(1.2, 0, 0)));

    // 始動器・インバータ盤
    let stg;
    if (st === 'dol') {
      stg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.14), M3(0x8f8a7d, { m: 0.1 }));
    } else if (st === 'yd') {
      stg = new THREE.Group();
      stg.add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.2), M3(0x9a8b5f, { m: 0.1 })));
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.08), M3(0x3a3a3a));
        c.position.set(-0.16 + i * 0.16, 0.12, 0.13);
        stg.add(c);
      }
    } else {
      stg = new THREE.Group();
      stg.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 0.36), M3(0x4c5a7a, { m: 0.2 })));
      const pnl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.02), M3(0x9fd3a8, { m: 0, r: 0.3 }));
      pnl.position.set(0, 0.3, 0.19);
      stg.add(pnl);
      for (let i = 0; i < 6; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.9, 0.12), M3(0x8a9099));
        fin.position.set(-0.25 + i * 0.1, -0.05, -0.24);
        stg.add(fin);
      }
    }
    stg.position.set(-0.4, 0.05, 1.8);
    const stName = MACH_START[st]?.name === '直入れ' ? '開閉器（直入れ）' : MACH_START[st]?.name === 'Y-Δ 始動' ? 'Y-Δ 始動器（電磁接触器 3 つ）' : 'インバータの盤（放熱板つき）';
    root.add(part('start', stName, stg, new THREE.Vector3(0, 0, 1.0)));

    const nowMap = {};
    root.traverse((o) => {
      if (o.userData?.key) nowMap[o.userData.key] = o.userData.name;
    });
    const newKeys = first ? Object.keys(nowMap) : Object.keys(nowMap).filter((k) => old[k] !== nowMap[k]);
    V3.parts = nowMap;

    // 組み込みの動き：替わった部品を外から所定位置へ
    V3.anim = [];
    let i = 0;
    const tNow = performance.now();
    root.traverse((o) => {
      const k = o.userData?.key;
      if (!k || !newKeys.includes(k)) return;
      const home = o.position.clone();
      const dir = o.userData.ex.lengthSq() > 0.01 ? o.userData.ex.clone().normalize() : new THREE.Vector3(0, 1, 0);
      const from = home.clone().add(dir.multiplyScalar(2.2));
      o.userData.home = home;
      V3.anim.push({ o, from, home, t0: tNow + (first ? i * 220 : 0), dur: 650 });
      o.position.copy(from);
      o.visible = false;
      i++;
    });
    root.traverse((o) => {
      if (o.userData?.key && !o.userData.home) o.userData.home = o.position.clone();
    });

    if (newEl) {
      if (!first && newKeys.length) {
        newEl.textContent = `＋ ${newKeys.map((k) => nowMap[k]).join('・')}`;
        newEl.hidden = false;
        clearTimeout(V3.nt);
        V3.nt = setTimeout(() => {
          if (newEl.isConnected) newEl.hidden = true;
        }, 2600);
      } else if (first) {
        newEl.hidden = true;
      }
    }
    if (partsEl) {
      const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
      partsEl.innerHTML = Object.entries(nowMap)
        .map(([k, n]) => `<span class="${newKeys.includes(k) && !first ? 'new' : ''}">${esc(n)}</span>`)
        .join('');
    }
  }

  function render(now) {
    if (V3.disposed || !V3.visible) return;
    if (now - V3.last < 33) return;
    const dt = Math.min(0.1, V3.last ? (now - V3.last) / 1000 : 0.033);
    V3.last = now;

    for (const a of V3.anim) {
      const u = Math.max(0, Math.min(1, (now - a.t0) / a.dur));
      a.o.visible = now >= a.t0;
      const e = 1 - Math.pow(1 - u, 3);
      a.o.position.lerpVectors(a.from, a.home, e);
    }
    V3.anim = V3.anim.filter((a) => now - a.t0 < a.dur + 50);

    V3.explode += (V3.explodeTo - V3.explode) * Math.min(1, dt * 6);
    root.traverse((o) => {
      if (!o.userData?.key || V3.anim.some((a) => a.o === o)) return;
      o.position.copy(o.userData.home).add(o.userData.ex.clone().multiplyScalar(V3.explode));
    });

    V3.rotor += (Math.max(0, getRpm()) / 60) * 2 * Math.PI * dt * 0.02;
    if (V3.spin) V3.spin.rotation.x = V3.rotor;
    const d = (7.8 + 3.2 * V3.explode) * V3.zoom;
    cam.position.set(Math.sin(V3.yaw) * Math.cos(V3.pitch) * d, Math.sin(V3.pitch) * d, Math.cos(V3.yaw) * Math.cos(V3.pitch) * d);
    cam.lookAt(0.35 + 0.2 * V3.explode, 0.1 + 0.3 * V3.explode, 0.3);
    R.render(scene, cam);
  }

  // 操作（1本指横回転・縦スクロール、2本指拡大縮小、ホイール、ダブルタップ復元）
  const el = R.domElement;
  el.style.touchAction = 'pan-y';
  const pts = new Map();
  let drag = null;
  let pinch = null;
  let lastTap = 0;
  const dist = () => {
    const [a, b] = [...pts.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const resetView = () => {
    V3.zoom = 1;
    V3.yaw = -0.6;
    V3.pitch = 0.35;
  };
  const onDown = (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      drag = { x: e.clientX, y: e.clientY, yaw: V3.yaw, pitch: V3.pitch, moved: false };
    } else if (pts.size === 2) {
      drag = null;
      pinch = { d: dist(), z: V3.zoom };
    }
  };
  const onMove = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      V3.zoom = clampZ((pinch.z * pinch.d) / Math.max(10, dist()));
      return;
    }
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      V3.yaw = drag.yaw + dx * 0.01;
      V3.pitch = Math.max(-0.2, Math.min(1.1, drag.pitch + dy * 0.005));
    }
  };
  const onUp = (e) => {
    if (e.type === 'pointerup' && drag && !drag.moved && e.pointerType !== 'mouse') {
      const now = performance.now();
      if (now - lastTap < 320) resetView(), (lastTap = 0);
      else lastTap = now;
    }
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!pts.size) drag = null;
  };
  const onWheel = (e) => {
    e.preventDefault();
    V3.zoom = clampZ(V3.zoom * (e.deltaY > 0 ? 1.1 : 0.9));
  };

  el.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('dblclick', resetView);

  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((es) => {
        V3.visible = !!es[0]?.isIntersecting;
      })
    : null;
  io?.observe(box);

  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
        if (V3.disposed) return;
        const w = box.clientWidth;
        const h = box.clientHeight;
        if (w > 10 && h > 10 && (w !== W || h !== H)) {
          W = w;
          H = h;
          R.setSize(w, h);
          cam.aspect = w / h;
          cam.updateProjectionMatrix();
        }
      })
    : null;
  ro?.observe(box);

  build3d(true);
  render(performance.now());

  return {
    ok: true,
    rebuild: (first = false) => build3d(first),
    render,
    zoom: (k) => {
      V3.zoom = clampZ(V3.zoom * k);
    },
    toggleExplode: () => {
      V3.explodeTo = V3.explodeTo ? 0 : 1;
      return !!V3.explodeTo;
    },
    resetView,
    dispose: () => {
      if (V3.disposed) return;
      V3.disposed = true;
      clearTimeout(V3.nt);
      io?.disconnect();
      ro?.disconnect();
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('dblclick', resetView);
      disposeObject3D(root);
      scene.clear?.();
      R.dispose?.();
      el.remove();
    },
  };
}
