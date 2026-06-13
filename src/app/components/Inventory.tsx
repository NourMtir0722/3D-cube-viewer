import { useState, useEffect } from "react";
import { Plus, Box, Clock, Star, MoreHorizontal, Edit3 } from "lucide-react";
import { projectId, publicAnonKey } from "/utils/supabase/info";
import { supabase } from "../utils/supabaseClient";
import type { CubeEntry } from "./inventoryTypes";
import { CubeMini3D } from "./CubeMini3D";

export type { CubeEntry };

const SERVER = `https://${projectId}.supabase.co/functions/v1/make-server-ca53f75a`;
const AUTH = `Bearer ${publicAnonKey}`;

// ── Flat unfolded cross, used in WorldBuilder picker ──────────────────────────
export function CubeMiniPreview({ colors, size = 20 }: { colors: string[]; size?: number }) {
  const [top, front, right, left, back, bottom] = colors;
  const S = size;
  return (
    <svg width={S * 4} height={S * 3} viewBox={`0 0 ${S * 4} ${S * 3}`}>
      <rect x={S}   y={0}   width={S} height={S} fill={top}    rx={2} />
      <rect x={0}   y={S}   width={S} height={S} fill={left}   rx={2} />
      <rect x={S}   y={S}   width={S} height={S} fill={front}  rx={2} />
      <rect x={S*2} y={S}   width={S} height={S} fill={right}  rx={2} />
      <rect x={S*3} y={S}   width={S} height={S} fill={back}   rx={2} />
      <rect x={S}   y={S*2} width={S} height={S} fill={bottom} rx={2} />
    </svg>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface InventoryProps {
  cubes: CubeEntry[];
  onCubesChange: (cubes: CubeEntry[]) => void;
  onOpenEditor: () => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function Inventory({ cubes, onCubesChange, onOpenEditor }: InventoryProps) {
  const [filter, setFilter] = useState<"all" | "starred">("all");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const BORDER = "rgba(60,140,220,0.18)";
  const BG_CARD = "rgba(10,20,45,0.7)";

  // ── Load cubes from server on mount ────────────────────────────────────────
  useEffect(() => {
    fetch(`${SERVER}/inventory`, { headers: { Authorization: AUTH } })
      .then((r) => r.json())
      .then((data: CubeEntry[]) => {
        if (Array.isArray(data)) onCubesChange(data);
      })
      .catch(console.log)
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel("inventory-sync")
      .on(
        "postgres_changes" as any,
        { event: "*", schema: "public", table: "kv_store_ca53f75a", filter: "key=eq.inventory:cubes" },
        (payload: any) => {
          const cubes: CubeEntry[] = payload.new?.value ?? [];
          if (Array.isArray(cubes)) onCubesChange(cubes);
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [onCubesChange]);

  function toggleStar(id: string) {
    onCubesChange(cubes.map((c) => c.id === id ? { ...c, starred: !c.starred } : c));
  }

  const visible = filter === "starred" ? cubes.filter((c) => c.starred) : cubes;

  return (
    <div className="absolute inset-0 flex flex-col" style={{ paddingTop: 64 }}>
      {/* ── Header ── */}
      <div className="flex items-center justify-between px-6 py-3 shrink-0" style={{ borderBottom: `1px solid ${BORDER}` }}>
        <div className="flex items-center gap-4">
          <h1 className="text-sm font-semibold" style={{ color: "#d0eeff" }}>Inventory</h1>
          <span className="text-xs font-mono" style={{ color: "rgba(140,200,255,0.35)" }}>
            {cubes.length} cube{cubes.length !== 1 ? "s" : ""}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {(["all", "starred"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className="px-3 py-1 rounded-md text-xs font-medium transition-all"
              style={{
                background: filter === f ? "rgba(30,100,200,0.3)" : "transparent",
                border: filter === f ? `1px solid rgba(80,160,255,0.3)` : `1px solid transparent`,
                color: filter === f ? "#d0eeff" : "rgba(140,200,255,0.45)",
              }}
            >
              {f === "starred" ? "★ Starred" : "All"}
            </button>
          ))}
          <button
            onClick={onOpenEditor}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all hover:opacity-90 active:scale-95"
            style={{
              background: "linear-gradient(135deg, #1a6fa8, #0e4d7a)",
              color: "#d0eeff",
              border: "1px solid rgba(100,200,255,0.3)",
              boxShadow: "0 0 12px rgba(30,120,200,0.25)",
            }}
          >
            <Plus size={12} />
            New Cube
          </button>
        </div>
      </div>

      {/* ── Grid ── */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
        {loading ? (
          <div className="flex items-center justify-center h-40">
            <span className="text-xs font-mono" style={{ color: "rgba(140,200,255,0.35)" }}>Loading inventory...</span>
          </div>
        ) : (
          <div className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
            {visible.map((cube) => (
              <div
                key={cube.id}
                onMouseEnter={() => setHoveredId(cube.id)}
                onMouseLeave={() => setHoveredId(null)}
                className="relative flex flex-col gap-3 p-4 rounded-xl transition-all"
                style={{
                  background: BG_CARD,
                  border: `1px solid ${hoveredId === cube.id ? "rgba(80,160,255,0.35)" : BORDER}`,
                  boxShadow: hoveredId === cube.id ? "0 0 24px rgba(30,100,200,0.25)" : "none",
                }}
              >
                {/* Star */}
                <button
                  onClick={() => toggleStar(cube.id)}
                  className="absolute top-3 right-3 z-10"
                  style={{ color: cube.starred ? "#fbbf24" : "rgba(140,200,255,0.2)", opacity: hoveredId === cube.id || cube.starred ? 1 : 0.4 }}
                >
                  <Star size={13} fill={cube.starred ? "#fbbf24" : "none"} />
                </button>

                {/* 3D Preview */}
                <div className="flex items-center justify-center py-1" style={{ minHeight: 120 }}>
                  {cube.faceGrid ? (
                    <CubeMini3D faceGrid={cube.faceGrid} size={120} />
                  ) : (
                    <div className="flex items-center justify-center size-[120px] rounded-lg" style={{ background: "rgba(10,20,50,0.5)" }}>
                      <Box size={32} style={{ color: cube.colors[1] ?? "#7dd4fc" }} />
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold truncate" style={{ color: "#d0eeff" }}>{cube.name}</span>
                  <div className="flex items-center gap-1.5">
                    <Clock size={10} style={{ color: "rgba(140,200,255,0.35)" }} />
                    <span className="text-xs" style={{ color: "rgba(140,200,255,0.35)" }}>{cube.createdAt}</span>
                  </div>
                </div>

                {/* Tag + actions */}
                <div className="flex items-center justify-between">
                  <span
                    className="text-xs px-2 py-0.5 rounded-full"
                    style={{ background: "rgba(30,80,180,0.2)", border: "1px solid rgba(60,140,220,0.2)", color: "rgba(140,200,255,0.6)" }}
                  >
                    {cube.tag}
                  </span>
                  <div className="flex items-center gap-1" style={{ opacity: hoveredId === cube.id ? 1 : 0, transition: "opacity 0.15s" }}>
                    <button
                      onClick={onOpenEditor}
                      title="Edit in Cube Editor"
                      className="flex items-center justify-center size-6 rounded transition-all hover:bg-white/10"
                      style={{ color: "rgba(140,200,255,0.6)" }}
                    >
                      <Edit3 size={11} />
                    </button>
                    <button
                      title="More options"
                      className="flex items-center justify-center size-6 rounded transition-all hover:bg-white/10"
                      style={{ color: "rgba(140,200,255,0.6)" }}
                    >
                      <MoreHorizontal size={11} />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* Add new card */}
            <button
              onClick={onOpenEditor}
              className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl transition-all"
              style={{ background: "transparent", border: `1px dashed rgba(60,140,220,0.25)`, color: "rgba(140,200,255,0.3)", minHeight: 220 }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "rgba(80,160,255,0.45)"; (e.currentTarget as HTMLElement).style.color = "rgba(140,200,255,0.6)"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.borderColor = "rgba(60,140,220,0.25)"; (e.currentTarget as HTMLElement).style.color = "rgba(140,200,255,0.3)"; }}
            >
              <Box size={24} />
              <span className="text-xs">New Cube</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
