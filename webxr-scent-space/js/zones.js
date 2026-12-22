// Dört koku bölgesinin ortak tanımı. Model Z ekseni boyunca uzanır:
// +Z ucu Menthol, -Z ucu Pitta (yani ileri yürüdükçe Menthol'dan Pitta'ya gidilir).
export const ZONE_Z = { mentholMin: 0.075, citrusMin: -0.045, chakraMin: -0.147 };

export const ZONES = [
  { id: 'mentol',    name: 'MENTOL',     color: '#78cdc3', center:  0.155 },
  { id: 'narenciye', name: 'NARENCİYE',  color: '#f2ae28', center:  0.015 },
  { id: 'chakra',    name: 'CHAKRA OIL', color: '#8c62b4', center: -0.100 },
  { id: 'pitta',     name: 'PİTTA',      color: '#b84830', center: -0.190 }
];

// Modelin kapladığı alan (metre, 1:70 ölçekte): x ±0.13, z ±0.25, yükseklik 0-0.12
export const MODEL_BOUNDS = { halfX: 0.13, halfZ: 0.25, maxY: 0.12 };

// Avatarın (1.60 m) 1:70 ölçekteki göz yüksekliği
export const AVATAR_EYE_Y = 1.6 / 70;

export function zoneIndexAt(z) {
  if (z > ZONE_Z.mentholMin) return 0;
  if (z > ZONE_Z.citrusMin) return 1;
  if (z > ZONE_Z.chakraMin) return 2;
  return 3;
}

// Her bölgenin ses ağırlığı (0-1). Merkezler arasında doğrusal geçiş yapar.
export function zoneWeights(z) {
  const c = ZONES.map((zone) => zone.center);
  const w = [0, 0, 0, 0];
  if (z >= c[0]) { w[0] = 1; return w; }
  if (z <= c[3]) { w[3] = 1; return w; }
  for (let i = 0; i < 3; i++) {
    if (z <= c[i] && z >= c[i + 1]) {
      const t = (c[i] - z) / (c[i] - c[i + 1]);
      w[i] = 1 - t;
      w[i + 1] = t;
      return w;
    }
  }
  return w;
}
