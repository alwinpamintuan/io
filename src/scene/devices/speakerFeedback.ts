import { CanvasTexture, CircleGeometry, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Vector3 } from 'three';
import type { Object3D } from 'three';
import { PALETTE } from '../materials';

export function createSpeakerFeedback(driver: Object3D, side: 'left' | 'right') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.font = '600 94px system-ui';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(side === 'left' ? 'L' : 'R', 64, 60);
  const texture = new CanvasTexture(canvas);
  const label = new Mesh(new PlaneGeometry(3.4, 3.4), new MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, fog: false,
  }));
  label.position.z = .45;
  label.renderOrder = 4;
  label.name = 'SpeakerChannel';
  label.visible = false;
  driver.add(label);

  const highlight = new Mesh(new CircleGeometry(2.35, 64), new MeshBasicMaterial({
    color: PALETTE.accent, transparent: true, depthWrite: false, depthTest: false, fog: false,
  }));
  highlight.name = 'ChannelHighlight';
  highlight.renderOrder = 3;
  highlight.visible = false;
  driver.add(highlight);

  const geometry = new RingGeometry(.92, 1, 128);
  function ring(name: string) {
    const mesh = new Mesh(geometry, new MeshBasicMaterial({
      color: PALETTE.accent, transparent: true, depthWrite: false, depthTest: false, fog: false,
    }));
    mesh.name = name;
    mesh.renderOrder = 4;
    mesh.visible = false;
    driver.add(mesh);
    return mesh;
  }
  const rim = ring('PlaybackRing');
  rim.scale.setScalar(3.18);
  const waves = Array.from({ length: 4 }, () => ring('SoundWave'));
  const direction = side === 'left' ? 1 : -1;
  const travel = new Vector3();
  let start: number | null = null;

  function stop() {
    rim.visible = false;
    highlight.visible = false;
    waves.forEach(wave => { wave.visible = false; });
    start = null;
  }

  return {
    side,
    update(playing: boolean, now: number, reduced: boolean, listener: Vector3, level: number, emphasis: number | null) {
      if (!playing || !label.visible) return stop();
      rim.visible = level > .001;
      rim.material.opacity = reduced ? 1 : level;
      highlight.visible = emphasis !== null && emphasis > 0;
      highlight.material.opacity = emphasis ?? 0;
      if (emphasis === 0) {
        waves.forEach(wave => { wave.visible = false; });
        start = null;
        return;
      }
      start ??= now;
      // Offset the waves from the viewing ray so they stay distinct as the camera moves.
      driver.worldToLocal(travel.copy(listener)).setLength(16);
      travel.x += direction * 5;
      travel.y -= 4;
      const phase = (now - start) / 175 + .35;
      for (const [index, wave] of waves.entries()) {
        wave.visible = reduced || phase >= index;
        if (!wave.visible) continue;
        const age = reduced ? index + .5 : (phase - index) % waves.length;
        const t = age / waves.length;
        wave.position.copy(travel).multiplyScalar(t);
        wave.position.z += .5;
        wave.rotation.y = direction * .2 * t;
        wave.scale.setScalar(3.2 + 10.8 * t);
        wave.material.opacity = (reduced ? 1 : level) * (emphasis ?? 1) * MathUtils.smoothstep(t, 0, .1)
          * (1 - MathUtils.smoothstep(t, .14, 1));
      }
    },
    detail(amount: number) {
      label.visible = amount > 0;
      label.material.opacity = amount;
      stop();
    },
    dispose() {
      geometry.dispose();
      rim.material.dispose();
      highlight.geometry.dispose();
      highlight.material.dispose();
      waves.forEach(wave => wave.material.dispose());
      label.geometry.dispose();
      label.material.dispose();
      texture.dispose();
    },
  };
}
