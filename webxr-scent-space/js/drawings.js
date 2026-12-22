import * as THREE from 'three';
import { ZONES, ZONE_Z, MODEL_BOUNDS, AVATAR_EYE_Y, zoneIndexAt } from './zones.js';

// PLAN, BOYUNA KESİT (A–A) ve ENİNE KESİT (B–B) panelleri.
// Çizimler modelin ortografik görüntüsünden üretilir; üzerindeki kırmızı nokta kullanıcının yerini gösterir.
// VR'da panellerin her biri kullanıcının önünde, yan tarafta asılı durur. Masaüstünde ekranın köşesinde küçük görünür.

const PAPER = 0xf1eee6;
const INK = '#1b1f27';
const ROSE = 0xe11d48;

const B = MODEL_BOUNDS;
const Y_SPAN = B.maxY + 0.01;          // gösterilen yükseklik: -0.01 ... 0.12
const Y_MID = (B.maxY - 0.01) / 2;     // 0.055
const Y_TOP = B.maxY;

const PAD = 0.008;
const TITLE_H = 0.026;

const VIEWS = {
  plan:  { key: 'plan',  title: 'PLAN',              ww: 2 * B.halfX, wh: 2 * B.halfZ, px: [520, 1000],  boardW: 0.150 },
  long:  { key: 'long',  title: 'BOYUNA KESİT A–A',  ww: 2 * B.halfZ, wh: Y_SPAN,     px: [1250, 325],  boardW: 0.420 },
  cross: { key: 'cross', title: 'ENİNE KESİT B–B',   ww: 2 * B.halfX, wh: Y_SPAN,     px: [640, 320],   boardW: 0.200 }
};

// Yerleşimler (panel merkezi). VR: rig koordinatı, metre. Masaüstü: kamera koordinatı, panel 0.2 ölçekte.
const VR_HEAD = new THREE.Vector3(0, 1.55, 0);
const LAYOUT = {
  vr: {
    scale: 1,
    plan:  [-0.30, 1.20, -0.42],
    long:  [0.34, 1.33, -0.50],
    cross: [0.23, 1.12, -0.46]
  },
  desktop: {
    scale: 0.24,
    plan:  [-0.100, 0.000, -0.12],
    long:  [0.072, 0.030, -0.12],
    cross: [0.096, -0.014, -0.12]
  }
};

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
    this.visible = true;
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
    this.holder.visible = this.visible;
  }

  // ---------------------------------------------------------------- çizim sahnesi

  _buildDrawScene(model) {
    this.drawScene = new THREE.Scene();
    this._crossFog = new THREE.Fog(PAPER, 1.02, 1.55);
    this.drawScene.background = new THREE.Color(PAPER);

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

    r.setRenderTarget(this.targets[key]);
    r.render(this.drawScene, this.cams[key]);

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

    const frame = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW + 0.004, boardH + 0.004),
      new THREE.MeshBasicMaterial({ color: 0x20242c })
    );
    frame.position.z = -0.001;
    frame.renderOrder = 1;
    root.add(frame);

    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW, boardH),
      new THREE.MeshBasicMaterial({ color: PAPER })
    );
    paper.renderOrder = 2;
    root.add(paper);

    // Başlık
    const titleCanvas = makeCanvas(1024, Math.round(1024 * TITLE_H / boardW));
    const titleTex = canvasTexture(titleCanvas);
    const title = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW, TITLE_H),
      new THREE.MeshBasicMaterial({ map: titleTex, toneMapped: false })
    );
    title.position.set(0, boardH / 2 - TITLE_H / 2, 0.0006);
    title.renderOrder = 3;
    root.add(title);

    // Çizim (render target)
    const drawing = new THREE.Mesh(
      new THREE.PlaneGeometry(drawW, drawH),
      new THREE.MeshBasicMaterial({ map: this.targets[view.key].texture, toneMapped: false })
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

    g.fillStyle = '#f1eee6';
    g.fillRect(0, 0, W, H);
    g.fillStyle = INK;
    g.textBaseline = 'middle';
    g.font = `bold ${Math.round(H * 0.50)}px system-ui, sans-serif`;
    g.textAlign = 'left';
    g.fillText(board.view.title, 26, H / 2 + 2);

    g.textAlign = 'right';
    g.font = `${Math.round(H * 0.40)}px system-ui, sans-serif`;
    g.fillStyle = '#4b5563';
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
      g.strokeStyle = '#f1eee6';
      g.strokeText(text, x, y);
      g.fillStyle = INK;
      g.fillText(text, x, y);
    };

    // Bölge sınırları
    g.setLineDash([10, 8]);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(27,31,39,0.45)';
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
      g.fillStyle = i % 2 === 0 ? INK : '#f1eee6';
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

    // Masaüstünde paneller kaburgaların önünde, her zaman en üstte çizilir; VR'da normal derinlik kullanılır.
    let order = 0;
    this.holder.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => { m.depthTest = isVR; m.depthWrite = isVR; });
      if (!obj.userData.baseOrder) obj.userData.baseOrder = obj.renderOrder || 0;
      obj.renderOrder = isVR ? obj.userData.baseOrder : 100 + obj.userData.baseOrder;
      order++;
    });

    Object.entries(this.boards).forEach(([key, board]) => {
      const pos = layout[key].map((v) => v / layout.scale);
      board.root.position.set(pos[0], pos[1], pos[2]);
      if (isVR) {
        const p = board.root.position;
        board.root.rotation.set(0, Math.atan2(VR_HEAD.x - p.x, VR_HEAD.z - p.z), 0);
      } else {
        board.root.rotation.set(0, 0, 0);
      }
    });
  }

  setVisible(visible) {
    this.visible = visible;
    this.holder.visible = visible;
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }

  // Her karede çağır: işaretçileri günceller, enine kesiti kullanıcının bulunduğu yere göre yeniler.
  update(timeSeconds) {
    if (!this.built || !this.visible) return;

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
      this._drawTitle(this.boards.cross, `Bölge: ${ZONES[zone].name}`, ZONES[zone].color);
    }

    if (Math.abs(z - this._crossZ) > 0.0015 && Math.abs(timeSeconds - this._crossTime) > 0.08) {
      this._renderCross(z);
      this._crossTime = timeSeconds;
    }
  }
}
