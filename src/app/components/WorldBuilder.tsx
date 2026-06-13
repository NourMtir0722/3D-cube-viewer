import { useEffect, useRef, useState, useCallback } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Trash2, RotateCcw, Plus, Wifi, WifiOff } from "lucide-react";
import { projectId, publicAnonKey } from "/utils/supabase/info";
import { supabase } from "../utils/supabaseClient";
import type { CubeEntry } from "./inventoryTypes";
import { CubeMiniPreview } from "./Inventory";
import { faceGridToMaterials, disposeMaterials } from "../utils/cubeTextures";
// Note: faceGridToTexture is used internally by faceGridToMaterials — no need to import separately

// ─── Constants ────────────────────────────────────────────────────────────────

const CELL = 1.2;
const GRID_HALF = 12;
const SERVER = `https://${projectId}.supabase.co/functions/v1/make-server-ca53f75a`;
const AUTH = `Bearer ${publicAnonKey}`;


// ─── Types ────────────────────────────────────────────────────────────────────

interface PlacedCubeRecord {
  id: string;
  entryId: string;
  name: string;
  wx: number;
  wy: number;
  wz: number;
  faceGrid: string[][][];
  colors: string[];
}

// ─── Component ────────────────────────────────────────────────────────────────

interface WorldBuilderProps {
  inventory: CubeEntry[];
}

export function WorldBuilder({ inventory }: WorldBuilderProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const meshMapRef = useRef<Map<string, THREE.Mesh>>(new Map());
  const ghostRef = useRef<THREE.Mesh | null>(null);
  const rafRef = useRef<number>(0);
  const placedRecordsRef = useRef<Map<string, PlacedCubeRecord>>(new Map());

  const [activeTool, setActiveTool] = useState<"place" | "erase">("place");
  const [selectedId, setSelectedId] = useState<string | null>(() => inventory[0]?.id ?? null);
  const [placedCount, setPlacedCount] = useState(0);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);

  const activeToolRef = useRef(activeTool);
  const selectedIdRef = useRef(selectedId);
  const inventoryRef = useRef(inventory);
  useEffect(() => { activeToolRef.current = activeTool; }, [activeTool]);
  useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);
  useEffect(() => { inventoryRef.current = inventory; }, [inventory]);

  useEffect(() => {
    if (inventory.length > 0 && !inventory.find((c) => c.id === selectedId)) {
      setSelectedId(inventory[0].id);
    }
  }, [inventory, selectedId]);

  // ── Spawn mesh from a placed record ─────────────────────────────────────────
  const spawnMesh = useCallback((rec: PlacedCubeRecord) => {
    const scene = sceneRef.current;
    if (!scene || meshMapRef.current.has(rec.id)) return;
    const geo = new THREE.BoxGeometry(CELL * 0.92, CELL * 0.92, CELL * 0.92);
    const mats = faceGridToMaterials(rec.faceGrid);
    const mesh = new THREE.Mesh(geo, mats);
    mesh.position.set(rec.wx, rec.wy, rec.wz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshMapRef.current.set(rec.id, mesh);
    placedRecordsRef.current.set(rec.id, rec);
    setPlacedCount(meshMapRef.current.size);
  }, []);

  const removeMesh = useCallback((id: string) => {
    const scene = sceneRef.current;
    const mesh = meshMapRef.current.get(id);
    if (!scene || !mesh) return;
    scene.remove(mesh);
    disposeMaterials(mesh.material as THREE.Material[]);
    (mesh.geometry as THREE.BufferGeometry).dispose();
    meshMapRef.current.delete(id);
    placedRecordsRef.current.delete(id);
    setPlacedCount(meshMapRef.current.size);
  }, []);

  // ── Load initial world state ─────────────────────────────────────────────────
  const loadWorld = useCallback(async () => {
    try {
      const res = await fetch(`${SERVER}/world`, { headers: { Authorization: AUTH } });
      const records: PlacedCubeRecord[] = await res.json();
      records.forEach(spawnMesh);
    } catch (e) {
      console.log("Error loading world:", e);
    } finally {
      setLoading(false);
    }
  }, [spawnMesh]);

  // ── Three.js setup ──────────────────────────────────────────────────────────
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x060e1a, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x060e1a, 0.035);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(50, mount.clientWidth / mount.clientHeight, 0.1, 200);
    camera.position.set(10, 12, 14);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.1;
    controls.minDistance = 4;
    controls.maxDistance = 40;
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0x8ab4f8, 0.6));
    const sun = new THREE.DirectionalLight(0xd0eeff, 1.4);
    sun.position.set(8, 14, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -20;
    sun.shadow.camera.right = sun.shadow.camera.top = 20;
    scene.add(sun);
    scene.add(Object.assign(new THREE.DirectionalLight(0x3060a0, 0.4), { position: new THREE.Vector3(-6, 4, -8) }));

    const grid = new THREE.GridHelper(GRID_HALF * 2 * CELL, GRID_HALF * 2, 0x1a4080, 0x0d2040);
    grid.position.y = -0.01;
    scene.add(grid);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(GRID_HALF * 2 * CELL, GRID_HALF * 2 * CELL),
      new THREE.MeshStandardMaterial({ visible: false })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.name = "floor";
    scene.add(floor);

    const ghost = new THREE.Mesh(
      new THREE.BoxGeometry(CELL * 0.92, CELL * 0.92, CELL * 0.92),
      new THREE.MeshStandardMaterial({ color: 0x7dd4fc, transparent: true, opacity: 0.35, depthWrite: false })
    );
    ghost.visible = false;
    scene.add(ghost);
    ghostRef.current = ghost;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-9999, -9999);

    function worldToCell(wx: number, wz: number) {
      return { cx: Math.round(wx / CELL), cz: Math.round(wz / CELL) };
    }

    function getHit(objects: THREE.Object3D[]) {
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(objects, false)[0] ?? null;
    }

    function onPointerMove(e: PointerEvent) {
      const rect = mount.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      const ghost = ghostRef.current;
      if (!ghost) return;

      const placedMeshes = [...meshMapRef.current.values()];
      const hitCube = getHit(placedMeshes);
      let wx: number, wz: number, wy: number;

      if (hitCube) {
        const norm = hitCube.face?.normal ?? new THREE.Vector3(0, 1, 0);
        wx = hitCube.object.position.x + norm.x * CELL;
        wz = hitCube.object.position.z + norm.z * CELL;
        wy = hitCube.object.position.y + norm.y * CELL;
      } else {
        const hitFloor = getHit([floor]);
        if (!hitFloor) { ghost.visible = false; return; }
        const { cx, cz } = worldToCell(hitFloor.point.x, hitFloor.point.z);
        wx = cx * CELL; wz = cz * CELL; wy = CELL / 2;
      }

      const entry = inventoryRef.current.find((c) => c.id === selectedIdRef.current);
      if (entry) {
        (ghost.material as THREE.MeshStandardMaterial).color.set(entry.colors[1] ?? "#7dd4fc");
      }
      ghost.visible = activeToolRef.current === "place";
      ghost.position.set(wx, wy, wz);
    }

    async function onClick(e: MouseEvent) {
      if (e.button !== 0) return;
      const ghost = ghostRef.current;
      if (!ghost || !ghost.visible) return;

      const gx = ghost.position.x;
      const gy = ghost.position.y;
      const gz = ghost.position.z;

      if (activeToolRef.current === "erase") {
        // Find the mesh being hovered (closest to ghost position)
        const entry = [...meshMapRef.current.entries()].find(([, m]) =>
          Math.abs(m.position.x - gx) < 0.1 &&
          Math.abs(m.position.y - gy) < 0.1 &&
          Math.abs(m.position.z - gz) < 0.1
        );
        if (entry) {
          const [id] = entry;
          removeMesh(id);
          fetch(`${SERVER}/world/remove/${id}`, {
            method: "DELETE",
            headers: { Authorization: AUTH },
          }).catch(console.log);
        }
        return;
      }

      const entryId = selectedIdRef.current;
      if (!entryId) return;
      const cubeEntry = inventoryRef.current.find((c) => c.id === entryId);
      if (!cubeEntry?.faceGrid) return;

      const { cx, cz } = worldToCell(gx, gz);
      const id = `${cx}:${cz}:${gy.toFixed(2)}`;
      if (meshMapRef.current.has(id)) return;

      const rec: PlacedCubeRecord = {
        id, entryId, name: cubeEntry.name,
        wx: gx, wy: gy, wz: gz,
        faceGrid: cubeEntry.faceGrid,
        colors: cubeEntry.colors,
      };

      spawnMesh(rec);

      fetch(`${SERVER}/world/place`, {
        method: "POST",
        headers: { Authorization: AUTH, "Content-Type": "application/json" },
        body: JSON.stringify(rec),
      }).catch(console.log);
    }

    mount.addEventListener("pointermove", onPointerMove);
    mount.addEventListener("click", onClick);

    function onResize() {
      if (!mount) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    }
    window.addEventListener("resize", onResize);

    function animate() {
      rafRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    }
    animate();

    // Load existing world
    loadWorld();

    return () => {
      cancelAnimationFrame(rafRef.current);
      mount.removeEventListener("pointermove", onPointerMove);
      mount.removeEventListener("click", onClick);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Realtime subscription ───────────────────────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel("world-sync")
      .on(
        "postgres_changes" as any,
        { event: "*", schema: "public", table: "kv_store_ca53f75a", filter: "key=eq.world:placed" },
        async (payload: any) => {
          const records: PlacedCubeRecord[] = payload.new?.value ?? [];
          const incomingIds = new Set(records.map((r) => r.id));

          // Remove cubes that no longer exist
          [...meshMapRef.current.keys()].forEach((id) => {
            if (!incomingIds.has(id)) removeMesh(id);
          });

          // Add cubes that are new
          records.forEach(spawnMesh);
        }
      )
      .subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
      });

    return () => { supabase.removeChannel(channel); };
  }, [spawnMesh, removeMesh]);

  // ── Ghost visibility ────────────────────────────────────────────────────────
  useEffect(() => {
    if (ghostRef.current) ghostRef.current.visible = activeTool === "place";
  }, [activeTool]);

  async function clearAll() {
    [...meshMapRef.current.keys()].forEach(removeMesh);
    fetch(`${SERVER}/world/clear`, { method: "DELETE", headers: { Authorization: AUTH } }).catch(console.log);
  }

  const BORDER = "rgba(60,140,220,0.18)";
  const BG_PANEL = "rgba(8,15,30,0.88)";
  const selectedEntry = inventory.find((c) => c.id === selectedId);

  return (
    <div className="absolute inset-0">
      <div ref={mountRef} className="absolute inset-0" />

      {/* Loading overlay */}
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center" style={{ background: "rgba(6,14,26,0.7)", zIndex: 10 }}>
          <span className="text-xs font-mono" style={{ color: "rgba(140,200,255,0.6)" }}>Loading world...</span>
        </div>
      )}

      {/* ── Left toolbar ── */}
      <div
        className="absolute left-4 top-1/2 -translate-y-1/2 flex flex-col gap-2 p-2"
        style={{ background: BG_PANEL, border: `1px solid ${BORDER}`, borderRadius: 10, backdropFilter: "blur(8px)", zIndex: 5 }}
      >
        <button
          onClick={() => setActiveTool("place")}
          title="Place cube"
          className="flex items-center justify-center size-8 rounded-md transition-all"
          style={{
            background: activeTool === "place" ? "rgba(30,100,200,0.4)" : "transparent",
            border: activeTool === "place" ? "1px solid rgba(80,160,255,0.4)" : "1px solid transparent",
            color: activeTool === "place" ? "#d0eeff" : "rgba(140,200,255,0.45)",
          }}
        >
          <Plus size={14} />
        </button>
        <button
          onClick={() => setActiveTool("erase")}
          title="Erase cube"
          className="flex items-center justify-center size-8 rounded-md transition-all"
          style={{
            background: activeTool === "erase" ? "rgba(200,60,60,0.25)" : "transparent",
            border: activeTool === "erase" ? "1px solid rgba(255,100,100,0.4)" : "1px solid transparent",
            color: activeTool === "erase" ? "#fca5a5" : "rgba(140,200,255,0.45)",
          }}
        >
          <Trash2 size={14} />
        </button>
        <div style={{ height: 1, background: BORDER, margin: "2px 0" }} />
        <button
          onClick={clearAll}
          title="Clear all"
          className="flex items-center justify-center size-8 rounded-md transition-all hover:bg-white/5"
          style={{ color: "rgba(140,200,255,0.35)" }}
        >
          <RotateCcw size={13} />
        </button>
      </div>

      {/* ── Inventory picker ── */}
      <div
        className="absolute right-4 top-1/2 -translate-y-1/2 flex flex-col gap-2 p-2"
        style={{ background: BG_PANEL, border: `1px solid ${BORDER}`, borderRadius: 10, backdropFilter: "blur(8px)", maxHeight: "70vh", overflowY: "auto", zIndex: 5 }}
      >
        <span className="text-xs font-mono px-1 pb-1" style={{ color: "rgba(140,200,255,0.35)", borderBottom: `1px solid ${BORDER}` }}>
          Cubes
        </span>
        {inventory.length === 0 ? (
          <span className="text-xs px-1" style={{ color: "rgba(140,200,255,0.3)" }}>No cubes yet</span>
        ) : (
          inventory.map((entry) => {
            const active = selectedId === entry.id;
            return (
              <button
                key={entry.id}
                onClick={() => { setSelectedId(entry.id); setActiveTool("place"); }}
                title={entry.name}
                className="flex flex-col items-center gap-1 p-1.5 rounded-lg transition-all"
                style={{
                  background: active ? "rgba(30,100,200,0.3)" : "transparent",
                  border: active ? "1px solid rgba(80,160,255,0.4)" : "1px solid transparent",
                }}
              >
                <CubeMiniPreview colors={entry.colors} size={13} />
                <span className="text-xs max-w-[60px] truncate" style={{ color: active ? "#d0eeff" : "rgba(140,200,255,0.45)" }}>
                  {entry.name}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* ── Status bar ── */}
      <div
        className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 px-4 py-2"
        style={{ background: BG_PANEL, border: `1px solid ${BORDER}`, borderRadius: 10, backdropFilter: "blur(8px)", zIndex: 5 }}
      >
        {selectedEntry && (
          <>
            <CubeMiniPreview colors={selectedEntry.colors} size={10} />
            <span className="text-xs" style={{ color: "#d0eeff" }}>{selectedEntry.name}</span>
            <div style={{ width: 1, height: 14, background: BORDER }} />
          </>
        )}
        <span className="text-xs font-mono" style={{ color: "rgba(140,200,255,0.35)" }}>
          {placedCount} cube{placedCount !== 1 ? "s" : ""} placed
        </span>
        <div style={{ width: 1, height: 14, background: BORDER }} />
        <div className="flex items-center gap-1">
          {connected
            ? <Wifi size={11} color="#4ade80" />
            : <WifiOff size={11} color="rgba(140,200,255,0.3)" />}
          <span className="text-xs" style={{ color: connected ? "#4ade80" : "rgba(140,200,255,0.3)" }}>
            {connected ? "Live" : "Connecting..."}
          </span>
        </div>
      </div>
    </div>
  );
}
