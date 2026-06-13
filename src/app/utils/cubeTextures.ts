import * as THREE from "three";

// Replicates the look of PixelCubeViewer: dark gaps, rounded tiles, cubie groups
export function faceGridToTexture(grid: string[][]): THREE.CanvasTexture {
  const SUBCELL = 28;
  const INNER_GAP = 1;
  const CUBIE_GAP = 5;
  const CUBIE_PX = SUBCELL * 3 + INNER_GAP * 2;
  const TOTAL = CUBIE_PX * 3 + CUBIE_GAP * 2;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TOTAL;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#030a16";
  ctx.fillRect(0, 0, TOTAL, TOTAL);

  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const cubieRow = Math.floor(row / 3);
      const cubieCol = Math.floor(col / 3);
      const subRow = row % 3;
      const subCol = col % 3;
      const x = cubieCol * (CUBIE_PX + CUBIE_GAP) + subCol * (SUBCELL + INNER_GAP);
      const y = cubieRow * (CUBIE_PX + CUBIE_GAP) + subRow * (SUBCELL + INNER_GAP);
      ctx.fillStyle = grid[row]?.[col] ?? "#808080";
      ctx.beginPath();
      (ctx as CanvasRenderingContext2D & { roundRect: (...a: unknown[]) => void })
        .roundRect(x, y, SUBCELL, SUBCELL, 3);
      ctx.fill();
    }
  }

  return new THREE.CanvasTexture(canvas);
}

// faceGrid matIdx: 0=+X(right), 1=-X(left), 2=+Y(top), 3=-Y(bottom), 4=+Z(front), 5=-Z(back)
export function faceGridToMaterials(faceGrid: string[][][]): THREE.MeshStandardMaterial[] {
  return faceGrid.map((grid) =>
    new THREE.MeshStandardMaterial({ map: faceGridToTexture(grid), roughness: 0.35, metalness: 0.1 })
  );
}

export function disposeMaterials(mats: THREE.Material | THREE.Material[]) {
  const arr = Array.isArray(mats) ? mats : [mats];
  arr.forEach((m) => {
    if ((m as THREE.MeshStandardMaterial).map) {
      (m as THREE.MeshStandardMaterial).map!.dispose();
    }
    m.dispose();
  });
}
