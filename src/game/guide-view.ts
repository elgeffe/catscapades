import * as THREE from "three";

/**
 * The faint dotted lines a scene asks for (`Simulation.guides`): from a thing
 * left poised to whatever it would hit if it went. A line whose far end is
 * ready as well is drawn brighter, so that the player can see the chain
 * joining up through the house, and see the gaps in it.
 */

const MOST = 24;

export class GuideView {
  readonly group = new THREE.Group();
  private readonly lines: THREE.Line[] = [];
  private readonly faint = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.05, gapSize: 0.06, transparent: true, opacity: 0.35, depthTest: false });
  private readonly bright = new THREE.LineDashedMaterial({ color: 0xffe08a, dashSize: 0.07, gapSize: 0.04, transparent: true, opacity: 0.85, depthTest: false });

  constructor() {
    for (let index = 0; index < MOST; index += 1) {
      const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const line = new THREE.Line(geometry, this.faint);
      line.visible = false;
      line.frustumCulled = false;
      line.renderOrder = 10;
      this.lines.push(line);
      this.group.add(line);
    }
  }

  update(guides: readonly { readonly from: THREE.Vector3; readonly to: THREE.Vector3; readonly lit: boolean }[]): void {
    this.lines.forEach((line, index) => {
      const guide = guides[index];
      line.visible = guide !== undefined;
      if (!guide) return;
      const position = line.geometry.getAttribute("position") as THREE.BufferAttribute;
      position.setXYZ(0, guide.from.x, guide.from.y, guide.from.z);
      position.setXYZ(1, guide.to.x, guide.to.y, guide.to.z);
      position.needsUpdate = true;
      line.material = guide.lit ? this.bright : this.faint;
      line.computeLineDistances();
    });
  }
}
