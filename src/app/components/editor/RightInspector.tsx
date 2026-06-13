import { TEXTURES } from "./textures";

const PANEL_BG     = "#080f1e";
const BORDER       = "rgba(60,140,220,0.14)";
const TEXT_DIM     = "rgba(100,170,240,0.4)";
const TEXT_MID     = "rgba(160,210,255,0.7)";
const TEXT_BRIGHT  = "#d0eeff";
const ACTIVE_RING  = "rgba(80,160,255,0.6)";

interface RightInspectorProps {
  selectedTexture: string | null;
  onTextureSelect: (id: string | null) => void;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p
      className="text-xs font-mono uppercase tracking-widest px-3 mb-2 mt-3"
      style={{ color: TEXT_DIM }}
    >
      {children}
    </p>
  );
}

export function RightInspector({ selectedTexture, onTextureSelect }: RightInspectorProps) {
  return (
    <div
      className="flex flex-col overflow-y-auto shrink-0"
      style={{ width: 200, background: PANEL_BG, borderLeft: `1px solid ${BORDER}` }}
    >
      {/* Header */}
      <div
        className="px-3 py-2.5 shrink-0"
        style={{ borderBottom: `1px solid ${BORDER}` }}
      >
        <span className="text-xs font-semibold tracking-wide" style={{ color: TEXT_BRIGHT }}>
          Textures
        </span>
      </div>

      <SectionLabel>Cube Texture</SectionLabel>

      {/* None / reset option */}
      <div className="px-3 mb-2">
        <button
          onClick={() => onTextureSelect(null)}
          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs transition-all"
          style={{
            background: selectedTexture === null ? "rgba(30,100,200,0.2)" : "rgba(10,30,70,0.4)",
            border: `1px solid ${selectedTexture === null ? ACTIVE_RING : BORDER}`,
            color: selectedTexture === null ? "#7dd4fc" : TEXT_MID,
          }}
        >
          {/* Checkerboard "none" preview */}
          <div
            className="shrink-0 rounded"
            style={{
              width: 28,
              height: 28,
              backgroundImage:
                "repeating-conic-gradient(#1a2a4a 0% 25%, #0a1428 0% 50%)",
              backgroundSize: "8px 8px",
              border: `1px solid ${BORDER}`,
            }}
          />
          <span className="font-mono" style={{ fontSize: 10, letterSpacing: "0.08em" }}>
            None (Blueprint)
          </span>
        </button>
      </div>

      {/* 3-column texture grid */}
      <div className="grid grid-cols-2 gap-2 px-3 pb-4">
        {TEXTURES.map((tex) => {
          const active = selectedTexture === tex.id;
          return (
            <button
              key={tex.id}
              onClick={() => onTextureSelect(active ? null : tex.id)}
              className="flex flex-col items-center gap-1.5 rounded-xl p-2 transition-all hover:scale-105 active:scale-95"
              style={{
                background: active ? "rgba(30,100,200,0.18)" : "rgba(10,25,55,0.5)",
                border: `1.5px solid ${active ? ACTIVE_RING : BORDER}`,
                boxShadow: active ? "0 0 10px rgba(80,160,255,0.25)" : "none",
              }}
            >
              {/* Texture preview swatch */}
              <div
                className="w-full rounded-lg"
                style={{
                  height: 44,
                  background: tex.preview,
                  border: `1px solid rgba(255,255,255,0.1)`,
                  imageRendering: "pixelated",
                }}
              />
              <span
                className="font-mono"
                style={{
                  fontSize: 9,
                  letterSpacing: "0.12em",
                  color: active ? "#7dd4fc" : TEXT_MID,
                }}
              >
                {tex.label.toUpperCase()}
              </span>
            </button>
          );
        })}
      </div>

      {/* Info note */}
      <div className="px-3 pb-4 mt-auto">
        <p
          className="text-center font-mono leading-relaxed"
          style={{ fontSize: 9, color: TEXT_DIM }}
        >
          Textures fill the base layer.
          Paint on top with any tool.
        </p>
      </div>
    </div>
  );
}
