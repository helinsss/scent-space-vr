import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { XRManager } from './xr-manager.js';
import { WebXRHandTracker } from './hand-tracking.js';
import { DesktopHandTracker } from './desktop-hands.js';
import { GestureRecognizer, GESTURE } from './gestures.js';
import { LocomotionController } from './locomotion.js';
import { ScentSpaceEnvironment } from './scent-space.js';
import { ScentAudio } from './audio.js';
import { DrawingBoards } from './drawings.js';

const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1015);

const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.002, 50);
const playerRig = new THREE.Group();
playerRig.add(camera);
scene.add(playerRig);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
container.appendChild(renderer.domElement);

const orbitControls = new OrbitControls(camera, renderer.domElement);
orbitControls.enableDamping = true;
orbitControls.target.set(0, 0.02286, 0);

const environment = new ScentSpaceEnvironment(scene);
const locomotion = new LocomotionController(playerRig, camera);
const audio = new ScentAudio();
const drawings = new DrawingBoards({ renderer, camera, playerRig });
const _headPos = new THREE.Vector3();

// Model yüklendiğinde plan / kesit panellerini kur
environment.ready.then(() => {
  if (environment.scentModel) drawings.build(environment.scentModel);
}).catch((err) => console.warn('Plan/kesit panelleri kurulamadı:', err));

// Ses tarayıcıda ancak bir tıklamadan sonra başlayabilir
window.addEventListener('pointerdown', () => audio.start(), { once: true });
const gestureRecognizer = new GestureRecognizer();
const xrHandTracker = new WebXRHandTracker(renderer, playerRig);
const desktopHandTracker = new DesktopHandTracker(
  document.getElementById('webcam-video'),
  document.getElementById('landmark-canvas'),
  document.getElementById('webcam-wrapper')
);

const vrStatusDot = new THREE.Mesh(
  new THREE.RingGeometry(0.004, 0.006, 20),
  new THREE.MeshBasicMaterial({ color: 0x64748b, side: THREE.DoubleSide })
);
vrStatusDot.position.set(0, -0.09, -0.35);
vrStatusDot.visible = false;
camera.add(vrStatusDot);

let isVRMode = false;
locomotion.reset(false);

const xrManager = new XRManager(renderer, (active) => {
  isVRMode = active;
  orbitControls.enabled = !active;
  vrStatusDot.visible = active;
  drawings.setMode(active);
  drawings.setAutoHidden(false);   // VR'a girerken / çıkarken paneller yeniden görünür
  document.getElementById('dbg-xr').textContent = active ? 'Quest 3 VR Aktif' : 'Masaüstü Modu';

  if (active) {
    desktopHandTracker.stop();
    document.getElementById('btn-start-cam').disabled = false;
    document.getElementById('btn-stop-cam').disabled = true;
    locomotion.reset(true);
  } else {
    xrHandTracker.hideVisuals();
    locomotion.reset(false);
  }
});

const SCENT_PROFILES = {
  menthol: {
    intensity: 4, pleasantness: 3, familiarity: 5, freshness: 4, sharpness: 3,
    note: 'Çağrışım: Temizlik, nane şekeri, baş ağrısı ve tıkanıklığı açan ferah nefes (Leaves, stem distillation)'
  },
  lemon: {
    intensity: 1, pleasantness: 2, familiarity: 4, freshness: 2, sharpness: 1,
    note: 'Çağrışım: Açlık hissi, limonlu kek, limon aromalı yiyecekler (Citrus lemon essential oil)'
  },
  orange: {
    intensity: 2, pleasantness: 2, familiarity: 3, freshness: 2, sharpness: 1,
    note: 'Çağrışım: Portakallı kek, meyveli tatlılar (Steam distillation)'
  },
  chakra: {
    intensity: 3, pleasantness: 2, familiarity: 1, freshness: 2, sharpness: 2,
    note: 'Çağrışım: Rahatlama, spa masajı, ormanda yürüyüş (Leaves, steam distillation — Herbal, Earthy, Woody)'
  },
  pitta: {
    intensity: 3, pleasantness: 2, familiarity: 3, freshness: 3, sharpness: 2,
    note: 'Çağrışım: Taze ahşap cilası / odunsu yüzey (Leaves — Woody, Earthy, Smoky)'
  },
  mintySweet: {
    intensity: 2, pleasantness: 1, familiarity: 4, freshness: 3, sharpness: 2,
    note: 'Karışım (3 damla Menthol + 4 damla Orange): Çocukluk, büyükannenin uzattığı naneli şeker'
  },
  freshGrounding: {
    intensity: 3.4, pleasantness: 2.5, familiarity: 3.4, freshness: 3.0, sharpness: 2.3,
    note: 'Karışım (%50 Menthol + %30 Chakra Oil + %20 Orange): Egzersiz sonrası serinletici ve zihin açıcı odunsu masaj yağı'
  }
};

const scentState = {
  intensity: 4,
  pleasantness: 3,
  familiarity: 5,
  freshness: 4,
  sharpness: 3
};

function syncSliders() {
  Object.keys(scentState).forEach((key) => {
    const slider = document.getElementById(`slider-${key}`);
    const label = document.getElementById(`val-${key}`);
    if (slider && label) {
      slider.value = scentState[key];
      label.textContent = `${Number(scentState[key]).toFixed(1)} / 5`;
    }
  });
}

function showToast(msg) {
  const el = document.getElementById('status-toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 4500);
}

document.getElementById('btn-enter-vr').addEventListener('click', async () => {
  audio.start();
  try {
    await xrManager.enterVR();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('btn-start-cam').addEventListener('click', async () => {
  try {
    await desktopHandTracker.start();
    document.getElementById('btn-start-cam').disabled = true;
    document.getElementById('btn-stop-cam').disabled = false;
    document.getElementById('dbg-hand').textContent = 'Webcam Aktif';
    drawings.setAutoHidden(true);   // kamera açılınca plan/kesit panelleri kaybolur
  } catch {
    showToast('Kamera erişimi reddedildi veya webcam bulunamadı.');
  }
});

document.getElementById('btn-stop-cam').addEventListener('click', () => {
  desktopHandTracker.stop();
  document.getElementById('btn-start-cam').disabled = false;
  document.getElementById('btn-stop-cam').disabled = true;
  document.getElementById('dbg-hand').textContent = 'Durduruldu';
  drawings.setAutoHidden(false);
});

document.getElementById('btn-sound').addEventListener('click', (e) => {
  audio.start();
  const on = audio.toggle();
  e.target.textContent = on ? 'Ses: Açık' : 'Ses: Kapalı';
});

const drawingsButton = document.getElementById('btn-drawings');
let drawingsLabelShown = true;
drawingsButton.addEventListener('click', () => { drawings.toggle(); });

document.getElementById('btn-reset-pos').addEventListener('click', () => {
  locomotion.reset(isVRMode);
  drawings.setAutoHidden(false);
});

document.getElementById('btn-toggle-panel').addEventListener('click', (e) => {
  const drawer = document.getElementById('control-drawer');
  drawer.classList.toggle('collapsed');
  e.target.textContent = drawer.classList.contains('collapsed') ? 'Paneli Göster' : 'Paneli Gizle';
});

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab, .tab-content').forEach((el) => el.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(tab.dataset.tab).classList.add('active');
  });
});

Object.keys(scentState).forEach((key) => {
  const slider = document.getElementById(`slider-${key}`);
  slider.addEventListener('input', () => {
    scentState[key] = parseFloat(slider.value);
    document.getElementById(`val-${key}`).textContent = `${scentState[key].toFixed(1)} / 5`;
  });
});

document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const profile = SCENT_PROFILES[btn.dataset.preset];
    if (profile) {
      scentState.intensity = profile.intensity;
      scentState.pleasantness = profile.pleasantness;
      scentState.familiarity = profile.familiarity;
      scentState.freshness = profile.freshness;
      scentState.sharpness = profile.sharpness;
      document.getElementById('association-note').textContent = profile.note;
      syncSliders();
    }
  });
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let prevTime = performance.now();
let frames = 0;
let fpsTimer = 0;

renderer.setAnimationLoop((now) => {
  const deltaTime = (now - prevTime) / 1000;
  prevTime = now;

  frames++;
  fpsTimer += deltaTime;
  if (fpsTimer >= 0.5) {
    document.getElementById('dbg-fps').textContent = Math.round(frames / fpsTimer);
    frames = 0;
    fpsTimer = 0;
  }

  const handsData = isVRMode ? xrHandTracker.getHandsData() : desktopHandTracker.update();
  const { gesture, activeHand } = gestureRecognizer.update(handsData);
  const moveStats = locomotion.update(gesture, deltaTime, isVRMode);

  if (isVRMode) {
    vrStatusDot.material.color.setHex(
      gesture === GESTURE.WALK_FORWARD ? 0x22c55e :
      gesture !== GESTURE.NONE ? 0xeab308 : 0x64748b
    );
  }

  document.getElementById('dbg-active-hand').textContent = activeHand;
  document.getElementById('dbg-gesture').textContent = gesture;
  document.getElementById('dbg-speed').textContent = `${moveStats.linearSpeed.toFixed(4)} u/s`;
  document.getElementById('dbg-rot').textContent = `${moveStats.angularSpeed.toFixed(2)} rad/s`;

  const currentZone = environment.update(now / 1000, scentState, playerRig.position);
  document.getElementById('zone-indicator').textContent = currentZone;

  camera.getWorldPosition(_headPos);
  audio.update(_headPos.z);

  // Yürüme başlayınca plan/kesit panelleri kendiliğinden kaybolur
  if (gesture === GESTURE.WALK_FORWARD) drawings.setAutoHidden(true);
  drawings.update(now / 1000);
  if (drawings.isShown !== drawingsLabelShown) {
    drawingsLabelShown = drawings.isShown;
    drawingsButton.textContent = drawingsLabelShown ? 'Plan/Kesit: Açık' : 'Plan/Kesit: Kapalı';
  }

  if (!isVRMode) {
    orbitControls.target.set(
      playerRig.position.x - Math.sin(playerRig.rotation.y) * 0.05,
      playerRig.position.y,
      playerRig.position.z - Math.cos(playerRig.rotation.y) * 0.05
    );
    orbitControls.update();
  }

  renderer.render(scene, camera);
});

// Test ve hata ayıklama için (tarayıcı konsolundan erişilebilir)
window.scentDebug = { environment, drawings, audio, camera, playerRig, renderer, scene, THREE };
