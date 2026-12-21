import * as THREE from 'three';
import { GESTURE } from './gestures.js';

export class LocomotionController {
  constructor(playerRig, camera) {
    this.playerRig = playerRig;
    this.camera = camera;

    this.scaleDenominator = 70;
    this.scaleRatio = 1 / this.scaleDenominator;
    this.referenceEyeHeight = 1.60;
    this.scaledEyeHeight = this.referenceEyeHeight * this.scaleRatio;

    this.walkSpeed = 1.4 * this.scaleRatio;
    this.turnSpeed = 1.35;

    this.currentLinearSpeed = 0;
    this.currentAngularSpeed = 0;

    this._forward = new THREE.Vector3();
    this._worldQuat = new THREE.Quaternion();
  }

  reset(isVR = false) {
    this.playerRig.position.set(0, isVR ? 0 : this.scaledEyeHeight, 0.25);
    this.playerRig.rotation.set(0, 0, 0);
  }

  update(gesture, deltaTime, isVR) {
    const dt = Math.min(deltaTime, 0.1);
    this.currentLinearSpeed = 0;
    this.currentAngularSpeed = 0;

    if (gesture === GESTURE.WALK_FORWARD) {
      this.camera.getWorldQuaternion(this._worldQuat);
      this._forward.set(0, 0, -1).applyQuaternion(this._worldQuat);
      this._forward.y = 0;

      if (this._forward.lengthSq() > 1e-6) {
        this._forward.normalize();
        this.playerRig.position.addScaledVector(this._forward, this.walkSpeed * dt);
        this.currentLinearSpeed = this.walkSpeed;
      }
    } else if (gesture === GESTURE.TURN_RIGHT) {
      this.playerRig.rotation.y -= this.turnSpeed * dt;
      this.currentAngularSpeed = -this.turnSpeed;
    } else if (gesture === GESTURE.TURN_LEFT) {
      this.playerRig.rotation.y += this.turnSpeed * dt;
      this.currentAngularSpeed = this.turnSpeed;
    }

    if (!isVR) {
      this.playerRig.position.y = this.scaledEyeHeight;
    }

    return {
      linearSpeed: this.currentLinearSpeed,
      angularSpeed: this.currentAngularSpeed
    };
  }
}
