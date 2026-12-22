import * as THREE from 'three';
import { ZONES, ZONE_Z, MODEL_BOUNDS, AVATAR_EYE_Y, zoneIndexAt } from './zones.js';

// PLAN, BOYUNA KESİT (A–A) ve ENİNE KESİT (B–B) panelleri.
// Çizimler modelin ortografik görüntüsünden üretilir; üzerindeki kırmızı nokta kullanıcının yerini gösterir.
// VR'da panellerin her biri kullanıcının önünde, yan tarafta asılı durur. Masaüstünde ekranın köşesinde küçük görünür.

const PANEL = 0x0b0f16;           // cam panelin koyu zemini
const PANEL_CSS = '#0b0f16';
const INK = '#e9eef6';            // çizgi ve yazı rengi (açık)
const PANEL_OPACITY = 0.55;
const ROSE = 0xe11d48;

const B = MODEL_BOUNDS;
const Y_SPAN = B.maxY + 0.01;          // gösterilen yükseklik: -0.01 ... 0.12
const Y_MID = (B.maxY - 0.01) / 2;     // 0.055
const Y_TOP = B.maxY;

const PAD = 0.006;
const TITLE_H = 0.024;
const GAP = 0.012;

const VIEWS = {
  plan:  { key: 'plan',  title: 'PLAN',              ww: 2 * B.halfX, wh: 2 * B.halfZ, px: [520, 1000],  boardW: 0.100 },
  long:  { key: 'long',  title: 'KESİT A–A',  ww: 2 * B.halfZ, wh: Y_SPAN,     px: [1250, 325],  boardW: 0.280 },
  cross: { key: 'cross', title: 'KESİT B–B',   ww: 2 * B.halfX, wh: Y_SPAN,     px: [640, 320],   boardW: 0.130 }
};

// Yerleşim: üç panel tek bir düzgün blok olur (solda plan, sağda üstte boyuna kesit, altında enine kesit).
// anchor = bloğun merkezi. VR: rig içinde, kullanıcının 0.5 m önünde. Masaüstü: kameranın önünde, ekranın sol kenarında.
const LAYOUT = {
  vr:      { scale: 1,   anchor: [0, 1.40, -0.50] },
  desktop: { scale: 0.2, anchor: [-0.0874, 0.0, -0.12] }
};

const MARK_K = 0.68;   // işaretçi boyutu (panel küçüldüğü için)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function canvasTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class DrawingBoards {
  constructor({ renderer, camera, playerRig }) {
    this.renderer = renderer;
    this.camera = camera;
    this.playerRig = playerRig;

    this.holder = new THREE.Group();
    this.holder.name = 'drawing-boards';
    this.boards = {};
    this.targets = {};
    this.built = false;
    this.userVisible = true;   // Plan/Kesit düğmesi
    this.autoHidden = false;   // kamera açılınca / yürüme başlayınca true
    this._fade = 1;
    this._lastT = null;
    this._mats = [];
    this.mode = 'desktop';

    this._p = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this._lastZone = -1;
    this._crossZ = null;
    this._crossTime = -1;

    this.camera.add(this.holder);
  }

  build(model) {
    if (this.built || !model) return;
    this._buildDrawScene(model);
    Object.values(VIEWS).forEach((view) => this._buildBoard(view));
    this._renderStatic();
    this._renderCross(0);
    this.built = true;
    this.setMode(this.mode === 'vr');
    this._collectMaterials();
  }

  // ---------------------------------------------------------------- çizim sahnesi

  _buildDrawScene(model) {
    this.drawScene = new THREE.Scene();
    this._crossFog = new THREE.Fog(PANEL, 1.02, 1.55);

    const materials = new Map();
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      let mat = materials.get(obj.material.uuid);
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({ color: obj.material.color, side: THREE.DoubleSide });
        materials.set(obj.material.uuid, mat);
      }
      this.drawScene.add(new THREE.Mesh(obj.geometry, mat));
    });

    const ortho = (l, r, t, b) => new THREE.OrthographicCamera(l, r, t, b, 0.01, 3);

    // Plan: yukarıdan bakış. Ekranın üstü -Z (yürüme yönü), sağı +X.
    const plan = ortho(-B.halfX, B.halfX, B.halfZ, -B.halfZ);
    plan.position.set(0, 1, 0);
    plan.up.set(0, 0, -1);
    plan.lookAt(0, 0, 0);

    // Boyuna kesit: +X'ten bakış, sağ taraf -Z (Pitta). Model x ≤ 0 yarısı kesilmiş gösterilir.
    const long = ortho(-B.halfZ, B.halfZ, Y_SPAN / 2, -Y_SPAN / 2);
    long.position.set(1, Y_MID, 0);
    long.up.set(0, 1, 0);
    long.lookAt(0, Y_MID, 0);

    // Enine kesit: +Z'den -Z'ye bakış, sağ taraf +X.
    const cross = ortho(-B.halfX, B.halfX, Y_SPAN / 2, -Y_SPAN / 2);
    cross.up.set(0, 1, 0);

    this.cams = { plan, long, cross };

    Object.values(VIEWS).forEach((view) => {
      const [w, h] = view.px;
      this.targets[view.key] = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
    });

    this.clipLong = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);   // x ≤ 0 kalır
    this.clipCross = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);  // z ≤ kesit düzlemi kalır
  }

  _renderView(key, clip, fog) {
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevXR = r.xr.enabled;
    const prevClip = r.clippingPlanes;

    r.xr.enabled = false;
    r.clippingPlanes = clip ? [clip] : [];
    this.drawScene.fog = fog || null;

    const prevColor = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);   // şeffaf arka plan

    r.setRenderTarget(this.targets[key]);
    r.clear();
    r.render(this.drawScene, this.cams[key]);

    r.setClearColor(prevColor, prevAlpha);

    r.setRenderTarget(prevTarget);
    r.clippingPlanes = prevClip;
    r.xr.enabled = prevXR;
  }

  _renderStatic() {
    this._renderView('plan', null, null);
    this._renderView('long', this.clipLong, null);
  }

  _renderCross(zc) {
    this.clipCross.constant = zc;
    const cam = this.cams.cross;
    cam.position.set(0, Y_MID, zc + 1);
    cam.lookAt(0, Y_MID, zc - 1);
    cam.updateMatrixWorld(true);
    // Uzaktaki kaburgalar kâğıt rengine doğru solar: öndeki kesit net, arkadakiler silik görünür.
    this._renderView('cross', this.clipCross, this._crossFog);
    this._crossZ = zc;
  }

  // ---------------------------------------------------------------- paneller

  _buildBoard(view) {
    const drawW = view.boardW;
    const drawH = drawW * view.wh / view.ww;
    const boardW = drawW + 2 * PAD;
    const boardH = drawH + 2 * PAD + TITLE_H;
    const drawY = -boardH / 2 + PAD + drawH / 2;

    const root = new THREE.Group();
    root.name = `board-${view.key}`;

    // İnce açık kenarlık + yarı şeffaf koyu zemin (cam görünümü)
    const frame = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW + 0.002, boardH + 0.002),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22 })
    );
    frame.position.z = -0.0004;
    frame.renderOrder = 1;
    root.add(frame);

    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW, boardH),
      new THREE.MeshBasicMaterial({ color: PANEL, transparent: true, opacity: PANEL_OPACITY })
    );
    paper.renderOrder = 2;
    root.add(paper);

    // Başlık
    const titleCanvas = makeCanvas(1024, Math.round(1024 * TITLE_H / boardW));
    const titleTex = canvasTexture(titleCanvas);
    const title = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW, TITLE_H),
      new THREE.MeshBasicMaterial({ map: titleTex, transparent: true, toneMapped: false })
    );
    title.position.set(0, boardH / 2 - TITLE_H / 2, 0.0006);
    title.renderOrder = 3;
    root.add(title);

    // Çizim (render target)
    const drawing = new THREE.Mesh(
      new THREE.PlaneGeometry(drawW, drawH),
      new THREE.MeshBasicMaterial({ map: this.targets[view.key].texture, transparent: true, toneMapped: false })
    );
    drawing.position.set(0, drawY, 0.0006);
    drawing.renderOrder = 3;
    root.add(drawing);

    // Etiketler / ölçek çubuğu
    const overlay = new THREE.Mesh(
      new THREE.PlaneGeometry(drawW, drawH),
      new THREE.MeshBasicMaterial({
        map: canvasTexture(this._makeOverlay(view)),
        transparent: true,
        toneMapped: false
      })
    );
    overlay.position.set(0, drawY, 0.0012);
    overlay.renderOrder = 4;
    root.add(overlay);

    // Konum işaretçileri
    const marks = new THREE.Group();
    marks.position.set(0, drawY, 0.002);
    root.add(marks);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false });
    const dotMat = new THREE.MeshBasicMaterial({ color: ROSE, depthTest: false });
    const ring = new THREE.Mesh(new THREE.CircleGeometry(0.0078, 24), ringMat);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0056, 24), dotMat);
    ring.scale.setScalar(MARK_K);
    dot.scale.setScalar(MARK_K);
    ring.renderOrder = 20;
    dot.renderOrder = 21;
    marks.add(ring, dot);

    let arrow = null;
    if (view.key === 'plan') {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.020);
      shape.lineTo(-0.0075, 0.004);
      shape.lineTo(0.0075, 0.004);
      shape.closePath();
      arrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), dotMat);
      arrow.scale.setScalar(MARK_K);
      arrow.renderOrder = 21;
      marks.add(arrow);
    }

    // Kesit çizgisi (plan ve boyuna kesitte, enine kesitin alındığı yeri gösterir)
    let cut = null;
    if (view.key !== 'cross') {
      const horizontal = view.key === 'plan';
      cut = new THREE.Mesh(
        new THREE.PlaneGeometry(horizontal ? drawW : 0.0012, horizontal ? 0.0012 : drawH),
        new THREE.MeshBasicMaterial({ color: ROSE, transparent: true, opacity: 0.75, depthTest: false })
      );
      cut.renderOrder = 19;
      marks.add(cut);
    }

    this.holder.add(root);
    this.boards[view.key] = {
      view, root, drawW, drawH, boardW, boardH, marks, dot, ring, arrow, cut,
      titleCanvas, titleTex
    };
    this._drawTitle(this.boards[view.key], '1:70', null);
  }

  // Dünya koordinatını (x,y,z) panelin çizim düzlemindeki koordinata çevirir
  _map(board, x, y, z) {
    const { view, drawW, drawH } = board;
    switch (view.key) {
      case 'plan':  return [(x / view.ww) * drawW, (-z / view.wh) * drawH];
      case 'long':  return [(-z / view.ww) * drawW, ((y - Y_MID) / view.wh) * drawH];
      default:      return [(x / view.ww) * drawW, ((y - Y_MID) / view.wh) * drawH];
    }
  }

  _drawTitle(board, sub, dotColor) {
    const c = board.titleCanvas;
    const g = c.getContext('2d');
    const { width: W, height: H } = c;

    g.clearRect(0, 0, W, H);
    g.fillStyle = INK;
    g.textBaseline = 'middle';
    g.font = `bold ${Math.round(H * 0.50)}px system-ui, sans-serif`;
    g.textAlign = 'left';
    g.fillText(board.view.title, 26, H / 2 + 2);

    g.textAlign = 'right';
    g.font = `${Math.round(H * 0.40)}px system-ui, sans-serif`;
    g.fillStyle = '#9aa6b8';
    g.fillText(sub, W - 26, H / 2 + 2);

    if (dotColor) {
      const w = g.measureText(sub).width;
      g.fillStyle = dotColor;
      g.beginPath();
      g.arc(W - 26 - w - H * 0.28, H / 2 + 2, H * 0.17, 0, Math.PI * 2);
      g.fill();
    }
    board.titleTex.needsUpdate = true;
  }

  _makeOverlay(view) {
    const [W, H] = view.px;
    const c = makeCanvas(W, H);
    const g = c.getContext('2d');
    const sx = W / view.ww;
    const sy = H / view.wh;

    // dünya -> piksel
    const toPx = {
      plan:  (x, y, z) => [(x + B.halfX) * sx, (z + B.halfZ) * sy],
      long:  (x, y, z) => [(-z + B.halfZ) * sx, (Y_TOP - y) * sy],
      cross: (x, y, z) => [(x + B.halfX) * sx, (Y_TOP - y) * sy]
    }[view.key];

    const fs = view.key === 'cross' ? 24 : 26;
    const halo = (text, x, y, align) => {
      g.textAlign = align;
      g.textBaseline = 'middle';
      g.font = `bold ${fs}px system-ui, sans-serif`;
      g.lineJoin = 'round';
      g.lineWidth = 7;
      g.strokeStyle = PANEL_CSS;
      g.strokeText(text, x, y);
      g.fillStyle = INK;
      g.fillText(text, x, y);
    };

    // Bölge sınırları
    g.setLineDash([10, 8]);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(233,238,246,0.40)';
    if (view.key !== 'cross') {
      [ZONE_Z.mentholMin, ZONE_Z.citrusMin, ZONE_Z.chakraMin].forEach((zb) => {
        const [px, py] = toPx(0, 0, zb);
        g.beginPath();
        if (view.key === 'plan') { g.moveTo(0, py); g.lineTo(W, py); }
        else { g.moveTo(px, 0); g.lineTo(px, H); }
        g.stroke();
      });
    }
    g.setLineDash([]);

    // Bölge adları
    if (view.key === 'plan') {
      ZONES.forEach((zone) => {
        const [, py] = toPx(0, 0, zone.center);
        g.fillStyle = zone.color;
        g.fillRect(10, py - 10, 20, 20);
        g.strokeStyle = INK;
        g.lineWidth = 2;
        g.strokeRect(10, py - 10, 20, 20);
        halo(zone.name, 38, py, 'left');
      });
      halo('YÜRÜME YÖNÜ ↑', W / 2, 22, 'center');
    } else if (view.key === 'long') {
      ZONES.forEach((zone) => {
        const [px] = toPx(0, 0, zone.center);
        g.fillStyle = zone.color;
        g.fillRect(px - 62, 14, 20, 20);
        g.strokeStyle = INK;
        g.lineWidth = 2;
        g.strokeRect(px - 62, 14, 20, 20);
        halo(zone.name, px - 34, 24, 'left');
      });
      halo('YÜRÜME YÖNÜ →', W / 2, H - 12, 'center');
    }

    // Zemin çizgisi
    if (view.key !== 'plan') {
      const [, gy] = toPx(0, 0, 0);
      g.fillStyle = INK;
      g.fillRect(0, gy - 1.5, W, 3);
      halo('± 0.00', 8, gy + 14, 'left');
    }

    // Ölçek çubuğu: 5 m (1:70'te 5/70 metre), 1 m'lik bölümlü
    const barPx = (5 / 70) * (view.key === 'long' ? sx : sx);
    const bx = W - barPx - 16;
    const by = H - (view.key === 'plan' ? 26 : 12);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i % 2 === 0 ? INK : PANEL_CSS;
      g.fillRect(bx + (barPx / 5) * i, by, barPx / 5, 7);
    }
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.strokeRect(bx, by, barPx, 7);
    halo('5 m', bx - 10, by + 4, 'right');

    return c;
  }

  // ---------------------------------------------------------------- yerleşim

  setMode(isVR) {
    this.mode = isVR ? 'vr' : 'desktop';
    if (!this.built) return;

    const layout = LAYOUT[this.mode];
    const parent = isVR ? this.playerRig : this.camera;
    parent.add(this.holder);
    this.holder.scale.setScalar(layout.scale);
    this.holder.position.set(...layout.anchor);
    this.holder.rotation.set(0, 0, 0);

    // Masaüstünde paneller kaburgaların önünde, her zaman en üstte çizilir; VR'da normal derinlik kullanılır.
    this.holder.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => { m.depthTest = isVR; m.depthWrite = false; });
      if (obj.userData.baseOrder === undefined) obj.userData.baseOrder = obj.renderOrder || 0;
      obj.renderOrder = isVR ? obj.userData.baseOrder : 100 + obj.userData.baseOrder;
    });

    // Düzgün blok: solda plan, sağda üstte boyuna kesit, onun altında enine kesit (hepsi aynı düzlemde)
    const { plan, long, cross } = this.boards;
    const rightW = Math.max(long.boardW, cross.boardW);
    const clusterW = plan.boardW + GAP + rightW;
    const clusterH = Math.max(plan.boardH, long.boardH + GAP + cross.boardH);
    const top = clusterH / 2;
    const left = -clusterW / 2;
    const rx = left + plan.boardW + GAP;

    plan.root.position.set(left + plan.boardW / 2, top - plan.boardH / 2, 0);
    long.root.position.set(rx + long.boardW / 2, top - long.boardH / 2, 0);
    cross.root.position.set(rx + cross.boardW / 2, top - long.boardH - GAP - cross.boardH / 2, 0);
    Object.values(this.boards).forEach((b) => b.root.rotation.set(0, 0, 0));
  }

  // --- görünürlük: kullanıcı düğmesi + otomatik gizleme (kamera açılınca / yürüme başlayınca)
  get isShown() {
    return this.userVisible && !this.autoHidden;
  }

  setAutoHidden(hidden) {
    this.autoHidden = hidden;
  }

  toggle() {
    if (this.isShown) {
      this.userVisible = false;
    } else {
      this.userVisible = true;
      this.autoHidden = false;
    }
    return this.isShown;
  }

  _collectMaterials() {
    this._mats = [];
    this.holder.traverse((obj) => {
      if (!obj.isMesh) return;
      const m = obj.material;
      m.transparent = true;
      this._mats.push({ m, base: m.opacity });
    });
  }

  _applyFade(dt) {
    const target = this.isShown ? 1 : 0;
    if (this._fade === target) return;
    const step = dt * 3.5;
    this._fade = target > this._fade ? Math.min(target, this._fade + step) : Math.max(target, this._fade - step);
    this._mats.forEach(({ m, base }) => { m.opacity = base * this._fade; });
    this.holder.visible = this._fade > 0.001;
  }

  // Her karede çağır: işaretçileri günceller, enine kesiti kullanıcının bulunduğu yere göre yeniler.
  update(timeSeconds) {
    if (!this.built) return;

    const dt = this._lastT === null ? 0.016 : Math.min(Math.max(timeSeconds - this._lastT, 0), 0.1);
    this._lastT = timeSeconds;
    this._applyFade(dt);
    if (!this.holder.visible) return;

    this.camera.getWorldPosition(this._p);
    this.camera.getWorldDirection(this._d);

    const x = clamp(this._p.x, -B.halfX + 0.006, B.halfX - 0.006);
    const z = clamp(this._p.z, -B.halfZ + 0.008, B.halfZ - 0.008);
    const y = AVATAR_EYE_Y;

    Object.values(this.boards).forEach((board) => {
      const [bx, by] = this._map(board, x, y, z);
      board.dot.position.set(bx, by, 0.0005);
      board.ring.position.set(bx, by, 0);

      if (board.arrow) {
        board.arrow.position.set(bx, by, 0.001);
        board.arrow.rotation.z = Math.atan2(-this._d.x, -this._d.z);
      }
      if (board.cut) {
        if (board.view.key === 'plan') board.cut.position.set(0, by, 0);
        else board.cut.position.set(bx, 0, 0);
      }
    });

    const zone = zoneIndexAt(z);
    if (zone !== this._lastZone) {
      this._lastZone = zone;
      this._drawTitle(this.boards.cross, ZONES[zone].name, ZONES[zone].color);
    }

    if (Math.abs(z - this._crossZ) > 0.0015 && Math.abs(timeSeconds - this._crossTime) > 0.08) {
      this._renderCross(z);
      this._crossTime = timeSeconds;
    }
  }
}
