import {
  Paintbrush,
  Eraser,
  PaintBucket,
  FlipHorizontal2,
  Undo2,
  Redo2,
  Trash2,
} from "lucide-react";
import { ActiveTool, EditorState, PALETTE_COLORS } from "./types";

interface LeftToolPanelProps {
  state: EditorState;
  onToolChange: (tool: ActiveTool) => void;
  onColorSelect: (hex: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
}

const PRIMARY_TOOLS: {
  id: ActiveTool;
  label: string;
  Icon: React.FC<{ size: number; strokeWidth?: number }>;
}[] = [
  { id: "brush",  label: "PAINT",  Icon: Paintbrush    },
  { id: "eraser", label: "ERASE",  Icon: Eraser        },
  { id: "fill",   label: "FILL",   Icon: PaintBucket   },
  { id: "mirror", label: "MIRROR", Icon: FlipHorizontal2 },
];

const ACTIVE_BG    = "#5B5CF6"; // indigo-500 — matches screenshot
const INACTIVE_BG  = "rgba(255,255,255,0.05)";
const PANEL_BG     = "rgba(18,18,28,0.97)";
const BORDER_COLOR = "rgba(255,255,255,0.07)";
const TEXT_DIM     = "rgba(255,255,255,0.35)";
const TEXT_MID     = "rgba(255,255,255,0.55)";

export function LeftToolPanel({
  state,
  onToolChange,
  onColorSelect,
  onUndo,
  onRedo,
  onClear,
}: LeftToolPanelProps) {
  return (
    <div
      className="flex flex-col h-full overflow-y-auto"
      style={{ width: 88, background: "rgba(8,10,20,0.9)", borderRight: `1px solid ${BORDER_COLOR}` }}
    >
      {/* ── Tools block ── */}
      <div
        className="flex flex-col gap-1.5 mx-2 mt-3 mb-1 p-2 rounded-2xl"
        style={{ background: PANEL_BG, border: `1px solid ${BORDER_COLOR}` }}
      >
        {/* Section label */}
        <p
          className="text-center px-1 pt-0.5 pb-1 font-mono tracking-widest"
          style={{ fontSize: 9, color: TEXT_DIM, letterSpacing: "0.18em" }}
        >
          TOOLS
        </p>

        {/* Primary tools */}
        {PRIMARY_TOOLS.map(({ id, label, Icon }) => {
          const active = state.activeTool === id;
          return (
            <button
              key={id}
              onClick={() => onToolChange(id)}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl transition-all active:scale-95"
              style={{
                background: active ? ACTIVE_BG : INACTIVE_BG,
                border: `1px solid ${active ? "rgba(120,120,255,0.4)" : BORDER_COLOR}`,
                boxShadow: active ? "0 0 12px rgba(91,92,246,0.5)" : "none",
                padding: "10px 4px 8px",
              }}
            >
              <Icon size={20} strokeWidth={1.6} />
              <span
                className="font-mono tracking-widest"
                style={{
                  fontSize: 8,
                  color: active ? "#fff" : TEXT_MID,
                  letterSpacing: "0.14em",
                }}
              >
                {label}
              </span>
            </button>
          );
        })}

        {/* Divider */}
        <div className="my-0.5" style={{ height: 1, background: BORDER_COLOR }} />

        {/* Action buttons: Undo, Redo, Clear */}
        {[
          { label: "UNDO",  Icon: Undo2,  onClick: onUndo  },
          { label: "REDO",  Icon: Redo2,  onClick: onRedo  },
          { label: "CLEAR", Icon: Trash2, onClick: onClear },
        ].map(({ label, Icon, onClick }) => (
          <button
            key={label}
            onClick={onClick}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl transition-all hover:bg-white/10 active:scale-95"
            style={{
              background: INACTIVE_BG,
              border: `1px solid ${BORDER_COLOR}`,
              padding: "10px 4px 8px",
            }}
          >
            <Icon size={18} strokeWidth={1.6} />
            <span
              className="font-mono tracking-widest"
              style={{ fontSize: 8, color: TEXT_MID, letterSpacing: "0.14em" }}
            >
              {label}
            </span>
          </button>
        ))}
      </div>

      {/* ── Colour palette ── */}
      <div className="flex flex-col gap-2 mx-2 mt-2 mb-3 p-2 rounded-2xl"
        style={{ background: PANEL_BG, border: `1px solid ${BORDER_COLOR}` }}
      >
        <p className="text-center font-mono tracking-widest pt-0.5"
          style={{ fontSize: 9, color: TEXT_DIM, letterSpacing: "0.18em" }}>
          COLOR
        </p>

        {/* Active colour swatch */}
        <div
          className="mx-auto rounded-lg"
          style={{
            width: 36, height: 36,
            background: state.selectedColor,
            border: "2px solid rgba(255,255,255,0.2)",
            boxShadow: `0 0 10px ${state.selectedColor}66`,
          }}
        />

        {/* Palette grid 2×4 */}
        <div className="grid grid-cols-2 gap-1">
          {PALETTE_COLORS.map(({ name, hex }) => {
            const active = state.selectedColor === hex;
            return (
              <button
                key={hex}
                onClick={() => onColorSelect(hex)}
                className="rounded-md transition-all hover:scale-110 active:scale-95"
                title={name}
                style={{
                  aspectRatio: "1",
                  background: hex,
                  border: active
                    ? "2px solid #fff"
                    : hex === "#FFFFFF"
                    ? "1.5px solid rgba(200,200,255,0.2)"
                    : "1.5px solid transparent",
                  boxShadow: active ? `0 0 8px ${hex}aa` : "none",
                }}
              />
            );
          })}
        </div>

        {/* Custom colour picker */}
        <label
          className="flex items-center justify-center rounded-lg cursor-pointer transition-colors hover:bg-white/10"
          style={{
            padding: "5px 0",
            border: `1px dashed ${BORDER_COLOR}`,
            color: TEXT_DIM,
            fontSize: 8,
            fontFamily: "monospace",
            letterSpacing: "0.1em",
          }}
          title="Custom colour"
        >
          + CUSTOM
          <input
            type="color"
            value={state.selectedColor}
            onChange={(e) => onColorSelect(e.target.value)}
            className="sr-only"
          />
        </label>
      </div>
    </div>
  );
}
