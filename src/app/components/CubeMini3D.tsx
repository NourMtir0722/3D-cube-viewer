import { useEffect, useRef } from "react";
import * as THREE from "three";
import { faceGridToMaterials } from "../utils/cubeTextures";

interface CubeMini3DProps {
  faceGrid: string[][][];
  size?: number;
}

export function CubeMini3D({ faceGrid, size = 120 }: CubeMini3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 20);
    camera.position.set(2.2, 1.6, 2.2);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.AmbientLight(0x8ab4f8, 0.9));
    const sun = new THREE.DirectionalLight(0xd0eeff, 1.6);
    sun.position.set(3, 5, 3);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x3060a0, 0.4);
    fill.position.set(-3, -1, -3);
    scene.add(fill);

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mats = faceGridToMaterials(faceGrid);
    const cube = new THREE.Mesh(geo, mats);
    scene.add(cube);

    let raf: number;
    function animate() {
      raf = requestAnimationFrame(animate);
      cube.rotation.y += 0.012;
      cube.rotation.x = 0.35;
      renderer.render(scene, camera);
    }
    animate();

    return () => {
      cancelAnimationFrame(raf);
      mats.forEach((m) => { (m.map as THREE.Texture | null)?.dispose(); m.dispose(); });
      geo.dispose();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={mountRef}
      style={{ width: size, height: size, flexShrink: 0 }}
    />
  );
}
