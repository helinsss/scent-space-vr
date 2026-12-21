import * as THREE from 'three';

export class WebXRHandTracker {
  constructor(renderer, playerRig) {
    this.renderer = renderer;
    this.playerRig = playerRig;
    this.hands = [];
    this.jointSpheres = [];

    for (let i = 0; i < 2; i++) {
      const hand = this.renderer.xr.getHand(i);
      this.playerRig.add(hand);
      this.hands.push(hand);

      const tipMeshes = {};
      ['thumb-tip', 'index-finger-tip', 'ring-finger-tip', 'pinky-finger-tip'].forEach((jointName) => {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.006, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0xe0b878 })
        );
        mesh.visible = false;
        this.playerRig.add(mesh);
        tipMeshes[jointName] = mesh;
      });
      this.jointSpheres.push(tipMeshes);
    }
  }

  getHandsData() {
    const results = [];

    this.hands.forEach((hand, idx) => {
      const joints = hand.joints;
      const spheres = this.jointSpheres[idx];

      if (!joints || !joints['wrist'] || !joints['thumb-tip'] || !joints['index-finger-tip']) {
        Object.values(spheres).forEach((m) => (m.visible = false));
        return;
      }

      const wrist = joints['wrist'];
      const middleMcp = joints['middle-finger-metacarpal'] || joints['middle-finger-phalanx-proximal'];
      const thumbTip = joints['thumb-tip'];
      const indexTip = joints['index-finger-tip'];
      const ringTip = joints['ring-finger-tip'];
      const pinkyTip = joints['pinky-finger-tip'];

      if (!middleMcp || !ringTip || !pinkyTip || wrist.position.lengthSq() === 0) {
        Object.values(spheres).forEach((m) => (m.visible = false));
        return;
      }

      spheres['thumb-tip'].position.copy(thumbTip.position);
      spheres['thumb-tip'].visible = true;
      spheres['index-finger-tip'].position.copy(indexTip.position);
      spheres['index-finger-tip'].visible = true;
      spheres['ring-finger-tip'].position.copy(ringTip.position);
      spheres['ring-finger-tip'].visible = true;
      spheres['pinky-finger-tip'].position.copy(pinkyTip.position);
      spheres['pinky-finger-tip'].visible = true;

      results.push({
        hand: idx === 0 ? 'Left/Hand-0' : 'Right/Hand-1',
        wrist: wrist.position,
        middleMcp: middleMcp.position,
        thumbTip: thumbTip.position,
        indexTip: indexTip.position,
        ringTip: ringTip.position,
        pinkyTip: pinkyTip.position
      });
    });

    return results;
  }

  hideVisuals() {
    this.jointSpheres.forEach((group) => {
      Object.values(group).forEach((m) => (m.visible = false));
    });
  }
}
