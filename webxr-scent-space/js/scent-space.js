import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Grasshopper/Rhino'dan gelen model (zaten 1:70 ölçekli, metre cinsinden).
// Sırayla denenir: önce index.html'in yanı, sonra deponun ana klasörü.
const SCENT_MODEL_CANDIDATES = [
  new URL('../scent-space-v3.glb', import.meta.url).href,
  new URL('../../scent-space-v3.glb', import.meta.url).href
];

// Model Z ekseni boyunca uzanır: +Z ucu Menthol, -Z ucu Pitta.
const ZONE_Z = { mentholMin: 0.075, citrusMin: -0.045, chakraMin: -0.147 };

export class ScentSpaceEnvironment {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.scale = 1 / 70;

    this.groundGeo = null;
    this.baseGroundY = null;

    this.woodyEarthyShells = [];
    this.hybridThreshold = [];
    this.mintCitrusCanopy = [];
    this.scaleFigures = [];

    this.scentModel = null;

    this._buildLighting();
    this._buildTopography();
    this._buildScentZones();
    this._buildScaleReferences();
    this._loadScentModel();
  }

  _buildLighting() {
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.15);
    this.root.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffe4b5, 1.6);
    this.sunLight.position.set(1.4, 2.5, 1.2);
    this.root.add(this.sunLight);

    this.scene.fog = new THREE.FogExp2(0x0f141b, 0.72);
  }

  _buildTopography() {
    this.groundGeo = new THREE.PlaneGeometry(0.9, 0.9, 72, 72);
    this.groundGeo.rotateX(-Math.PI / 2);

    const pos = this.groundGeo.attributes.position;
    this.baseGroundY = new Float32Array(pos.count);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const ridge = Math.sin(x * 13) * Math.cos(z * 11) * 0.005;
      const bay = Math.sin((x + z) * 9) * 0.0025;
      this.baseGroundY[i] = ridge + bay;
      pos.setY(i, this.baseGroundY[i]);
    }
    this.groundGeo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0x222831,
      roughness: 0.88,
      metalness: 0.08
    });
    this.root.add(new THREE.Mesh(this.groundGeo, mat));

    const grid = new THREE.GridHelper(0.9, 45, 0x475569, 0x1e293b);
    grid.position.y = 0.0004;
    this.root.add(grid);
  }

  _buildScentZones() {
    const woodyMat = new THREE.MeshStandardMaterial({
      color: 0xb07d4f,
      roughness: 0.55,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide
    });

    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 1.5 - Math.PI * 0.25;
      const radius = 0.065 + (i % 5) * 0.014;
      const height = (2.8 + (i % 4) * 0.55) * this.scale;
      const geo = new THREE.CylinderGeometry(radius, radius * 1.15, height, 7, 1, true, angle, 0.42);
      const mesh = new THREE.Mesh(geo, woodyMat);
      mesh.position.set(0, height / 2, 0.13);
      mesh.userData = { index: i };
      this.root.add(mesh);
      this.woodyEarthyShells.push(mesh);
    }

    const blendMat = new THREE.MeshStandardMaterial({
      color: 0x9b87b5,
      roughness: 0.35,
      transparent: true,
      opacity: 0.8
    });

    for (let i = 0; i < 24; i++) {
      const w = 0.0025;
      const h = (3.4 + Math.sin(i * 0.55) * 0.85) * this.scale;
      const d = 0.022;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), blendMat);
      const xOffset = ((i - 11.5) / 11.5) * 0.11;
      const zOffset = Math.cos(i * 0.5) * 0.025;
      rib.position.set(xOffset, h / 2, zOffset);
      rib.userData = { baseX: xOffset, index: i };
      this.root.add(rib);
      this.hybridThreshold.push(rib);
    }

    const freshMat = new THREE.MeshStandardMaterial({
      color: 0x52b69a,
      roughness: 0.28,
      transparent: true,
      opacity: 0.76
    });

    for (let i = 0; i < 24; i++) {
      const size = (0.85 + (i % 4) * 0.28) * this.scale;
      const panel = new THREE.Mesh(new THREE.OctahedronGeometry(size, 0), freshMat);
      const spreadX = Math.sin(i * 1.15) * 0.095;
      const spreadZ = -0.13 + Math.cos(i * 0.85) * 0.07;
      const heightY = (2.35 + (i % 5) * 0.36) * this.scale;
      panel.position.set(spreadX, heightY, spreadZ);
      panel.userData = { baseY: heightY, index: i };
      this.root.add(panel);
      this.mintCitrusCanopy.push(panel);
    }
  }

  _buildScaleReferences() {
    const humanH = 1.70 * this.scale;
    const refMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x334155
    });

    [
      [0.04, 0.17],
      [-0.045, 0.01],
      [0.04, -0.15]
    ].forEach(([x, z]) => {
      const figure = new THREE.Mesh(new THREE.CapsuleGeometry(0.0026, humanH - 0.0052, 4, 8), refMat);
      figure.position.set(x, humanH / 2, z);
      this.root.add(figure);
      this.scaleFigures.push(figure);
    });
  }

  async _loadScentModel() {
    const loader = new GLTFLoader();
    let gltf = null;

    for (const url of SCENT_MODEL_CANDIDATES) {
      try {
        gltf = await loader.loadAsync(url);
        break;
      } catch (err) {
        console.warn('Model bulunamadı, sıradaki yol deneniyor:', url);
      }
    }

    if (!gltf) {
      console.warn('scent-space-v3.glb yüklenemedi; eski prosedürel sahne gösteriliyor.');
      return;
    }

    this.scentModel = this._optimiseModel(gltf.scene);
    this.root.add(this.scentModel);

    // Eski prosedürel kokuları ve insan figürlerini gizle.
    [...this.woodyEarthyShells, ...this.hybridThreshold, ...this.mintCitrusCanopy, ...this.scaleFigures]
      .forEach((obj) => { obj.visible = false; });
  }

  // 609 ayrı parçayı malzeme başına tek parçada birleştirir (Quest 3 için ~22 çizim çağrısı).
  _optimiseModel(source) {
    source.updateMatrixWorld(true);

    const groups = new Map();
    source.traverse((obj) => {
      if (!obj.isMesh) return;
      const geo = obj.geometry.clone();
      geo.applyMatrix4(obj.matrixWorld);
      const key = obj.material.uuid;
      if (!groups.has(key)) groups.set(key, { material: obj.material, geos: [] });
      groups.get(key).geos.push(geo);
    });

    const result = new THREE.Group();
    result.name = 'scent-space-model';

    groups.forEach(({ material, geos }) => {
      const mat = new THREE.MeshStandardMaterial({
        color: material.color,
        roughness: 0.6,
        metalness: 0.0,
        side: THREE.DoubleSide
      });
      const merged = mergeGeometries(geos, false);
      if (merged) {
        result.add(new THREE.Mesh(merged, mat));
      } else {
        geos.forEach((geo) => result.add(new THREE.Mesh(geo, mat)));
      }
    });

    return result;
  }

  loadArchitecturalGLTF(url, applyOneToSeventyScale = true) {
    const loader = new GLTFLoader();
    loader.load(url, (gltf) => {
      const model = gltf.scene;
      if (applyOneToSeventyScale) {
        model.scale.setScalar(this.scale);
      }
      this.root.add(model);
    });
  }

  update(time, rawScent, playerPos) {
    const s = {
      intensity: rawScent.intensity / 5,
      pleasantness: rawScent.pleasantness / 5,
      familiarity: rawScent.familiarity / 5,
      freshness: rawScent.freshness / 5,
      sharpness: rawScent.sharpness / 5
    };

    const pos = this.groundGeo.attributes.position;
    const topoAmp = 0.25 + s.familiarity * 1.45;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, this.baseGroundY[i] * topoAmp);
    }
    pos.needsUpdate = true;

    const enclosure = 1.35 - s.pleasantness * 0.55;
    const heightScale = 0.65 + s.intensity * 0.85;
    this.woodyEarthyShells.forEach((mesh) => {
      mesh.scale.set(enclosure, heightScale, enclosure);
      mesh.rotation.y = (s.sharpness - 0.5) * 0.95 + (mesh.userData.index % 2 === 0 ? 0.14 : -0.14) * s.sharpness;
    });

    this.hybridThreshold.forEach((rib) => {
      const distToUser = rib.position.distanceTo(playerPos);
      const bodyOpening = Math.max(0, 0.11 - distToUser) * 0.45;
      const voidSpread = 0.6 + s.freshness * 1.0 + bodyOpening * 6;

      rib.position.x = rib.userData.baseX * voidSpread;
      rib.rotation.y = (s.sharpness - 0.5) * 1.45;
      rib.rotation.z = Math.sin(time * 0.7 + rib.userData.index * 0.4) * 0.08 * (1 - s.sharpness);
    });

    this.mintCitrusCanopy.forEach((panel) => {
      const distToUser = panel.position.distanceTo(playerPos);
      const bodyLift = Math.max(0, 0.13 - distToUser) * 0.24;
      const canopyScale = 0.6 + s.freshness * 0.85;

      panel.scale.setScalar(canopyScale);
      panel.position.y =
        panel.userData.baseY +
        bodyLift +
        Math.sin(time * 0.9 + panel.userData.index) * 0.0025 * s.pleasantness;
      panel.rotation.y = s.sharpness * 1.25 + time * 0.15;
    });

    if (this.scentModel) {
      if (playerPos.z > ZONE_Z.mentholMin) {
        return 'Konum: Menthol Bölgesi — Ferah Nefes & Sivri Kristaller';
      }
      if (playerPos.z > ZONE_Z.citrusMin) {
        return 'Konum: Lemon & Orange Bölgesi — Narenciye Açıklığı';
      }
      if (playerPos.z > ZONE_Z.chakraMin) {
        return 'Konum: Chakra Oil Bölgesi — Orman Yürüyüşü & Dalgalı Zar';
      }
      return 'Konum: Pitta Bölgesi — Taze Ahşap Dokusu & Kabaran Zemin';
    }

    if (playerPos.z > 0.045) {
      return 'Konum: Chakra Oil & Pitta Bölgesi — Orman Yürüyüşü & Taze Ahşap Dokusu';
    }
    if (playerPos.z < -0.045) {
      return 'Konum: Menthol, Lemon & Orange Bölgesi — Ferah Nefes & Narenciye Açıklığı';
    }
    return 'Konum: Geçiş Eşiği — "Minty Sweet" (3:4) & "Fresh Grounding" (5:3:2) Karışım Bölgesi';
  }
}
