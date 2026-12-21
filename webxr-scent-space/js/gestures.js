export const GESTURE = {
  NONE: 'NONE',
  WALK_FORWARD: 'WALK_FORWARD', // Başparmak + İşaret
  TURN_RIGHT: 'TURN_RIGHT',     // Başparmak + Serçe
  TURN_LEFT: 'TURN_LEFT'        // Başparmak + Yüzük
};

export class GestureRecognizer {
  constructor() {
    this.pressThreshold = 0.34;
    this.releaseThreshold = 0.46;
    this.currentGesture = GESTURE.NONE;
    this.activeHand = '-';
  }

  update(handsData) {
    if (!handsData || handsData.length === 0) {
      this.currentGesture = GESTURE.NONE;
      this.activeHand = '-';
      return { gesture: this.currentGesture, activeHand: this.activeHand };
    }

    let detected = GESTURE.NONE;
    let chosenHand = '-';

    for (const hand of handsData) {
      const palmScale = Math.max(0.01, this._dist(hand.wrist, hand.middleMcp));
      const dIndex = this._dist(hand.thumbTip, hand.indexTip) / palmScale;
      const dRing = this._dist(hand.thumbTip, hand.ringTip) / palmScale;
      const dPinky = this._dist(hand.thumbTip, hand.pinkyTip) / palmScale;

      const indexActive = this.currentGesture === GESTURE.WALK_FORWARD
        ? dIndex < this.releaseThreshold
        : dIndex < this.pressThreshold;

      const pinkyActive = this.currentGesture === GESTURE.TURN_RIGHT
        ? dPinky < this.releaseThreshold
        : dPinky < this.pressThreshold;

      const ringActive = this.currentGesture === GESTURE.TURN_LEFT
        ? dRing < this.releaseThreshold
        : dRing < this.pressThreshold;

      if (indexActive) {
        detected = GESTURE.WALK_FORWARD;
        chosenHand = hand.hand;
        break;
      }
      if (pinkyActive) {
        detected = GESTURE.TURN_RIGHT;
        chosenHand = hand.hand;
        break;
      }
      if (ringActive) {
        detected = GESTURE.TURN_LEFT;
        chosenHand = hand.hand;
        break;
      }
    }

    this.currentGesture = detected;
    this.activeHand = chosenHand;
    return { gesture: this.currentGesture, activeHand: this.activeHand };
  }

  _dist(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = (a.z || 0) - (b.z || 0);
    return Math.hypot(dx, dy, dz);
  }
}
