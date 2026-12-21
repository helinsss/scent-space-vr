export class XRManager {
  constructor(renderer, onSessionChange) {
    this.renderer = renderer;
    this.onSessionChange = onSessionChange;
    this.session = null;
  }

  async checkSupport() {
    if (!navigator.xr) return false;
    try {
      return await navigator.xr.isSessionSupported('immersive-vr');
    } catch {
      return false;
    }
  }

  async enterVR() {
    if (!navigator.xr) {
      throw new Error('Tarayıcınız WebXR desteklemiyor. Lütfen Meta Quest Browser kullanın.');
    }

    const supported = await this.checkSupport();
    if (!supported) {
      throw new Error('Bu cihazda immersive-vr oturumu desteklenmiyor.');
    }

    this.session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['hand-tracking', 'local-floor', 'bounded-floor']
    });

    this.session.addEventListener('end', () => {
      this.session = null;
      this.onSessionChange(false);
    });

    try {
      this.renderer.xr.setReferenceSpaceType('local-floor');
    } catch {
      this.renderer.xr.setReferenceSpaceType('local');
    }

    await this.renderer.xr.setSession(this.session);
    this.onSessionChange(true);
  }
}
