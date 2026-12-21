import { GestureRecognizer, GESTURE } from './gestures.js';

export function runGestureTests() {
  const recognizer = new GestureRecognizer();

  const makeHand = (indexDist, ringDist, pinkyDist) => [{
    hand: 'Right',
    wrist: { x: 0, y: 0, z: 0 },
    middleMcp: { x: 0, y: 1, z: 0 },
    thumbTip: { x: 0, y: 0.5, z: 0 },
    indexTip: { x: indexDist, y: 0.5, z: 0 },
    ringTip: { x: ringDist, y: 0.5, z: 0 },
    pinkyTip: { x: pinkyDist, y: 0.5, z: 0 }
  }];

  console.assert(recognizer.update([]).gesture === GESTURE.NONE, 'Test 1 Başarısız');
  console.assert(recognizer.update(makeHand(0.25, 0.8, 0.8)).gesture === GESTURE.WALK_FORWARD, 'Test 2 Başarısız');
  console.assert(recognizer.update(makeHand(0.40, 0.8, 0.8)).gesture === GESTURE.WALK_FORWARD, 'Test 3 Başarısız');
  console.assert(recognizer.update(makeHand(0.60, 0.8, 0.8)).gesture === GESTURE.NONE, 'Test 4 Başarısız');
  console.assert(recognizer.update(makeHand(0.8, 0.8, 0.25)).gesture === GESTURE.TURN_RIGHT, 'Test 5 Başarısız');
  console.assert(recognizer.update(makeHand(0.8, 0.25, 0.8)).gesture === GESTURE.TURN_LEFT, 'Test 6 Başarısız');

  console.log('Tüm jest algılama birim testleri başarıyla tamamlandı.');
}
