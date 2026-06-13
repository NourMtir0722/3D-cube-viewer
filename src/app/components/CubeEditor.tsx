import { useState, useEffect, useRef, useCallback } from "react";
import {
  EditorState,
  DEFAULT_EDITOR_STATE,
  ActiveTool,
  ActiveView,
  FaceLabel,
  SelectedTile,
} from "./editor/types";
import { EditorTopBar } from "./editor/EditorTopBar";
import { LeftToolPanel } from "./editor/LeftToolPanel";
import { RightInspector } from "./editor/RightInspector";
import { ViewSwitcher } from "./editor/ViewSwitcher";
import { FaceGrid2D } from "./editor/FaceGrid2D";
import { StatusBar } from "./editor/StatusBar";
import { PixelCubeHandle } from "./PixelCubeViewer";

interface CubeEditorProps {
  cubeRef: React.RefObject<PixelCubeHandle>;
  onClose: () => void;
  onSaveToInventory: (colors: string[], faceGrid: string[][][], name: string) => void;
}

export function CubeEditor({ cubeRef, onClose, onSaveToInventory }: CubeEditorProps) {
  const [state, setState] = useState<EditorState>(DEFAULT_EDITOR_STATE);
  const stateRef = useRef(state);
  stateRef.current = state;

  const update = (patch: Partial<EditorState>) =>
    setState((prev) => ({ ...prev, ...patch }));

  // Sync paint mode into Three.js whenever relevant state changes
  useEffect(() => {
    const cube = cubeRef.current;
    if (!cube) return;
    if (state.activeView === "3d") {
      cube.setPaintMode({ tool: state.activeTool, color: state.selectedColor });
    } else {
      cube.setPaintMode(null);
    }
  }, [state.activeTool, state.selectedColor, state.activeView, cubeRef]);

  // Wire color-picker callback; clean up on unmount
  useEffect(() => {
    const cube = cubeRef.current;
    if (!cube) return;
    cube.setOnColorPick((color) => update({ selectedColor: color }));
    return () => {
      cube.setOnColorPick(null);
      cube.setPaintMode(null);
    };
  }, [cubeRef]);

  // Esc closes editor; Ctrl+Z undo; Ctrl+Y / Ctrl+Shift+Z redo
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); return; }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "z" && !e.shiftKey) { e.preventDefault(); cubeRef.current?.undo(); }
        if (e.key === "y" || (e.key === "z" && e.shiftKey)) { e.preventDefault(); cubeRef.current?.redo(); }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose, cubeRef]);

  const centerCanvasRef = useRef<HTMLDivElement>(null);
  const [previewing, setPreviewing] = useState(false);
  const [shareLabel, setShareLabel] = useState("Share");

  const SAVE_KEY = "rubiks-cube-paint-state";

  const handleSave = useCallback(() => {
    const cube = cubeRef.current;
    if (!cube) return;
    const data = cube.exportPaintState();
    localStorage.setItem(SAVE_KEY, data);
    update({ hasUnsavedChanges: false });
    const colors = cube.getFaceColors();
    const faceGrid = cube.getFaceGridData();
    onSaveToInventory(colors, faceGrid, stateRef.current.projectName);
  }, [cubeRef, onSaveToInventory]);

  const handleShare = useCallback(() => {
    const data = cubeRef.current?.exportPaintState();
    if (!data) return;
    const encoded = btoa(unescape(encodeURIComponent(data)));
    const url = `${window.location.origin}${window.location.pathname}#cube=${encoded}`;
    navigator.clipboard.writeText(url).then(() => {
      setShareLabel("Copied!");
      setTimeout(() => setShareLabel("Share"), 2000);
    });
  }, [cubeRef]);

  // Load saved state on mount; also handle hash-based shared state
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith("#cube=")) {
      try {
        const encoded = hash.slice(6);
        const data = decodeURIComponent(escape(atob(encoded)));
        // slight delay to ensure cube is initialized
        setTimeout(() => cubeRef.current?.importPaintState(data), 500);
        return;
      } catch { /* ignore */ }
    }
    const saved = localStorage.getItem(SAVE_KEY);
    if (saved) {
      setTimeout(() => cubeRef.current?.importPaintState(saved), 500);
    }
  }, [cubeRef]);

  return (
    /*
     * Root is pointer-events:none so the transparent centre passes all mouse
     * events straight down to the Three.js canvas. Each opaque panel
     * re-enables pointer-events individually.
     */
    <div
      className="absolute inset-0 flex flex-col"
      style={{ zIndex: 50, pointerEvents: "none" }}
    >
      {/* ── Top Bar ── */}
      {!previewing && (
        <div style={{ pointerEvents: "auto" }}>
          <EditorTopBar
            state={state}
            onClose={onClose}
            onProjectNameChange={(name) => update({ projectName: name })}
            onPreview={() => setPreviewing(true)}
            onShare={handleShare}
            onSave={handleSave}
            shareLabel={shareLabel}
          />
        </div>
      )}

      {/* ── Middle row ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* Left tool panel */}
        {!previewing && (
          <div style={{ pointerEvents: "auto" }}>
            <LeftToolPanel
              state={state}
              onToolChange={(tool: ActiveTool) => update({ activeTool: tool })}
              onColorSelect={(hex) => update({ selectedColor: hex })}
              onUndo={() => cubeRef.current?.undo()}
              onRedo={() => cubeRef.current?.redo()}
              onClear={() => cubeRef.current?.clear()}
            />
          </div>
        )}

        {/* Centre canvas — completely transparent in 3D/anatomy modes */}
        <div className="flex-1 relative" ref={centerCanvasRef}>

          {/* View Switcher floats at top-centre, captures its own clicks */}
          <div
            className="absolute top-4 left-0 right-0 flex justify-center z-10"
            style={{ pointerEvents: "none" }}
          >
            <div style={{ pointerEvents: "auto" }}>
              <ViewSwitcher
                activeView={state.activeView}
                onChange={(view: ActiveView) => update({ activeView: view })}
              />
            </div>
          </div>

          {/* 2D mode fills the centre; 3D/anatomy modes are fully transparent */}
          {state.activeView === "2d" ? (
            <div className="absolute inset-0" style={{ pointerEvents: "auto" }}>
              <FaceGrid2D
                activeTool={state.activeTool}
                selectedColor={state.selectedColor}
                selectedFace={state.selectedFace}
                selectedTile={state.selectedTile}
                onTileSelect={(tile: SelectedTile) =>
                  update({ selectedTile: tile, selectedFace: tile.face, inspectorTarget: "tile" })
                }
                onFaceSelect={(face: FaceLabel) =>
                  update({ selectedFace: face, selectedTile: null, inspectorTarget: "face" })
                }
              />
            </div>
          ) : null}
        </div>

        {/* Right inspector panel */}
        {!previewing && (
          <div style={{ pointerEvents: "auto" }}>
            <RightInspector
              selectedTexture={state.selectedTexture}
              onTextureSelect={(id) => {
                update({ selectedTexture: id });
                cubeRef.current?.applyTexture(id);
              }}
            />
          </div>
        )}
      </div>

      {/* ── Status Bar ── */}
      {!previewing && (
        <div style={{ pointerEvents: "auto" }}>
          <StatusBar
            state={state}
            onZoomChange={(zoom) => update({ zoomPercent: zoom })}
          />
        </div>
      )}

      {/* ── Preview exit button (floats over the cube) ── */}
      {previewing && (
        <div
          className="absolute top-4 right-4 flex items-center gap-2"
          style={{ zIndex: 60, pointerEvents: "auto" }}
        >
          <span className="text-xs" style={{ color: "rgba(140,200,255,0.5)" }}>Preview Mode</span>
          <button
            onClick={() => setPreviewing(false)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all hover:opacity-80"
            style={{ color: "#d0eeff", border: "1px solid rgba(100,200,255,0.3)", background: "rgba(20,60,120,0.4)" }}
          >
            Exit Preview
          </button>
        </div>
      )}
    </div>
  );
}
