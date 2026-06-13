import { useRef, useState, useEffect, useCallback } from "react";
import { PixelCubeViewer, PixelCubeHandle, FaceName, FACE_ORDER } from "./components/PixelCubeViewer";
import { ViewerHUD } from "./components/ViewerHUD";
import { CubeEditor } from "./components/CubeEditor";
import { AppNav, AppPage } from "./components/AppNav";
import { WorldBuilder } from "./components/WorldBuilder";
import { Inventory } from "./components/Inventory";
import type { CubeEntry } from "./components/inventoryTypes";

const PROJECT_ID = import.meta.env.VITE_SUPABASE_PROJECT_ID;
const SERVER = `https://${PROJECT_ID}.supabase.co/functions/v1/make-server-ca53f75a`;
const AUTH = `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`;

export default function App() {
  const cubeRef = useRef<PixelCubeHandle>(null);
  const [selectedFace, setSelectedFace] = useState<FaceName | null>(null);
  const [resetCamera, setResetCamera] = useState(0);
  const [anatomyMode, setAnatomyMode] = useState(false);
  const [editorMode, setEditorMode] = useState(false);
  const [activePage, setActivePage] = useState<AppPage>("editor");
  const [inventory, setInventory] = useState<CubeEntry[]>([]);

  const addToInventory = useCallback((colors: string[], faceGrid: string[][][], name: string) => {
    const entry: CubeEntry = {
      id: `cube-${Date.now()}`,
      name,
      colors,
      faceGrid,
      createdAt: "Just now",
      starred: false,
      tag: "Custom",
    };
    setInventory((prev) => {
      const exists = prev.findIndex((c) => c.name === name);
      if (exists >= 0) {
        const next = [...prev];
        next[exists] = { ...entry, id: prev[exists].id };
        return next;
      }
      return [entry, ...prev];
    });
    // Push to server so all collaborators see it
    fetch(`${SERVER}/inventory`, {
      method: "POST",
      headers: { Authorization: AUTH, "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    }).catch(console.log);
    return entry;
  }, []);

  const handleSaveToInventory = useCallback((colors: string[], faceGrid: string[][][], name: string) => {
    addToInventory(colors, faceGrid, name);
    setEditorMode(false);
    setActivePage("world");
  }, [addToInventory]);

  const selectFace = useCallback((face: FaceName | null) => {
    setSelectedFace((prev) => {
      const next = prev === face ? null : face;
      cubeRef.current?.highlightFace(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (activePage !== "editor") return;
      const idx = parseInt(e.key) - 1;
      if (idx >= 0 && idx < FACE_ORDER.length) selectFace(FACE_ORDER[idx]);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectFace, activePage]);

  const Background = () => (
    <>
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            "repeating-linear-gradient(rgba(100,180,255,0.07) 0px, rgba(100,180,255,0.07) 1px, transparent 1px, transparent 40px), repeating-linear-gradient(90deg, rgba(100,180,255,0.07) 0px, rgba(100,180,255,0.07) 1px, transparent 1px, transparent 40px)",
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: "radial-gradient(ellipse at center, transparent 40%, #020810 100%)" }}
      />
    </>
  );

  return (
    <div className="size-full relative overflow-hidden" style={{ background: "#060e1a" }}>
      <Background />

      {/* ── World Builder ── */}
      {activePage === "world" && (
        <WorldBuilder inventory={inventory} />
      )}

      {/* ── Cube Editor ── */}
      {activePage === "editor" && (
        <>
          <div className="absolute inset-0">
            <PixelCubeViewer
              ref={cubeRef}
              autoSpin={false}
              spinSpeed={0.5}
              resetCamera={resetCamera}
              onFaceSelect={(face) => setSelectedFace(face)}
            />
          </div>
          <ViewerHUD
            selectedFace={selectedFace}
            onSelectFace={selectFace}
            onMove={(name) => cubeRef.current?.pushMove(name)}
            onScramble={() => { selectFace(null); cubeRef.current?.scramble(); }}
            onReset={() => { cubeRef.current?.reset(); setSelectedFace(null); }}
            anatomyMode={anatomyMode}
            onToggleAnatomy={() => {
              const next = !anatomyMode;
              setAnatomyMode(next);
              cubeRef.current?.showAnatomy(next);
              if (next) selectFace(null);
            }}
            onEditCube={() => setEditorMode(true)}
          />
          {editorMode && (
            <CubeEditor
              cubeRef={cubeRef}
              onClose={() => setEditorMode(false)}
              onSaveToInventory={handleSaveToInventory}
            />
          )}
        </>
      )}

      {/* ── Inventory ── */}
      {activePage === "inventory" && (
        <Inventory
          cubes={inventory}
          onCubesChange={setInventory}
          onOpenEditor={() => setActivePage("editor")}
        />
      )}

      {/* ── Global Nav ── */}
      {!editorMode && <AppNav activePage={activePage} onChange={setActivePage} />}
    </div>
  );
}
