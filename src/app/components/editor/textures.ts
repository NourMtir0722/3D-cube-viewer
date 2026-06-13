// Procedural texture definitions for the cube editor.
// Each texture returns 9 cell colors (row-major 3×3) for a given cubie's
// position (faceRow 0-2, faceCol 0-2) within the Rubik's face.

export interface MaterialProps {
  roughness: number;
  metalness: number;
  colorHex?: string;        // tints the material (default white = no tint)
  emissiveHex?: string;
  emissiveIntensity?: number;
  // MeshPhysicalMaterial extras
  transmission?: number;
  thickness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  iridescence?: number;
  iridescenceIOR?: number;
  ior?: number;
}

export interface TextureDef {
  id: string;
  label: string;
  // CSS gradient/color used for the UI preview card
  preview: string;
  material: MaterialProps;
  fn: (faceRow: number, faceCol: number) => string[];
}

// ── helpers ────────────────────────────────────────────────────────────────────

function grid(colors: string[]): (fr: number, fc: number) => string[] {
  return () => [...colors];
}

function interleave(
  a: string,
  b: string,
  shift: number
): (fr: number, fc: number) => string[] {
  return (fr) => {
    const off = (fr + shift) % 2;
    return Array.from({ length: 9 }, (_, i) => ((i + off) % 2 === 0 ? a : b));
  };
}

// ── 9 textures ─────────────────────────────────────────────────────────────────

export const TEXTURES: TextureDef[] = [
  // 1. Glass — liquid ice
  {
    id: "glass",
    label: "Glass",
    preview: "linear-gradient(135deg, #e4f4ff 0%, #c0dff5 40%, #8bbad8 100%)",
    material: {
      roughness: 0.04,
      metalness: 0.0,
      colorHex: "#b8dcf4",   // cool ice-blue tint on the material
      transmission: 0.72,
      thickness: 1.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 0.0,
      ior: 1.31,
    },
    fn: (fr, fc) => {
      // Diagonal highlight top-left → shadow bottom-right, shifted by cubie position
      // so the light direction reads consistently across the whole face
      const hi  = "#e0f4ff"; // near-white highlight
      const lo  = "#aad0ea"; // mid ice blue
      const mid = "#c4e4f8"; // base
      const sh  = "#88b8d4"; // shadow
      const dp  = "#6a9cbe"; // deep shadow

      // 3×3 gradient grid (row 0 = top, col 0 = left)
      const base: string[][] = [
        [hi,  hi,  mid],
        [hi,  mid, lo ],
        [mid, lo,  sh ],
      ];

      // Shift the gradient based on cubie position in the face
      // so edge cubies don't all look identical
      const r0 = (fr + fc) % 3;
      const shades = [hi, mid, lo, sh, dp];
      return base.flat().map((c, i) => {
        // Slightly deepen corners opposite to the highlight
        const row = Math.floor(i / 3), col = i % 3;
        if (row === 2 && col === 2 && fr >= 1 && fc >= 1) return dp;
        if (row === 0 && col === 0 && fr === 0 && fc === 0) return hi;
        // Small positional variation
        const idx = shades.indexOf(c);
        const shifted = Math.max(0, Math.min(shades.length - 1, idx + r0 - 1));
        return shades[shifted];
      });
    },
  },

  // 2. Wood
  {
    id: "wood",
    label: "Wood",
    preview: "linear-gradient(180deg, #8B5E3C 0%, #6B3A1F 50%, #9a6a45 100%)",
    material: { roughness: 0.9, metalness: 0.0 },
    fn: (fr) => {
      const grains = [
        ["#a0633a", "#8B5030", "#9a5c38"],
        ["#6B3A1F", "#5c2e14", "#6B3A1F"],
        ["#8B5030", "#7a4428", "#9a5c38"],
      ];
      // Shift rows based on face position so grain feels continuous
      const rows = grains.map((_, i) => grains[(i + fr) % 3]);
      return [...rows[0], ...rows[1], ...rows[2]];
    },
  },

  // 3. Lava
  {
    id: "lava",
    label: "Lava",
    preview: "radial-gradient(circle at 40% 60%, #ff4500 0%, #cc2200 40%, #1a0800 100%)",
    material: { roughness: 0.8, metalness: 0.0, emissiveHex: "#ff2200", emissiveIntensity: 0.4 },
    fn: (fr, fc) => {
      const dark = "#1a0800";
      const hot  = "#ff4500";
      const warm = "#cc2200";
      const glow = "#ff7700";
      // Crack pattern varies by face position
      const patterns = [
        [dark, warm, dark, hot, dark, warm, dark, dark, hot],
        [warm, dark, hot, dark, glow, dark, hot, warm, dark],
        [hot, dark, warm, dark, dark, hot, dark, warm, dark],
      ];
      return [...patterns[(fr + fc) % 3]];
    },
  },

  // 4. Ice
  {
    id: "ice",
    label: "Ice",
    preview: "linear-gradient(135deg, #c8e8ff 0%, #e8f6ff 50%, #80c4f0 100%)",
    material: { roughness: 0.05, metalness: 0.1 },
    fn: (fr, fc) => {
      const base  = "#c0e4ff";
      const light = "#e0f4ff";
      const crack = "#6090c0";
      const mid   = "#a0c8f0";
      // Cracks run diagonally, shifted by face position
      const crackCells = new Set([(fr + fc) % 9, (fr * 2 + fc + 3) % 9]);
      return Array.from({ length: 9 }, (_, i) =>
        crackCells.has(i) ? crack : i === 4 ? light : i % 2 === 0 ? base : mid
      );
    },
  },

  // 5. Grass
  {
    id: "grass",
    label: "Grass",
    preview: "linear-gradient(180deg, #4caf50 0%, #2e7d32 100%)",
    material: { roughness: 0.95, metalness: 0.0 },
    fn: (fr) => {
      const light = "#5cb85c";
      const mid   = "#3a7d44";
      const dark  = "#2d6035";
      const soil  = "#4a3020";
      // Top rows green, bottom row soil
      const top  = [light, mid, light, mid, dark, mid, light, mid, light];
      const botR = [mid, dark, mid, soil, dark, soil, mid, soil, mid];
      return fr < 2 ? top : botR;
    },
  },

  // 6. Stone
  {
    id: "stone",
    label: "Stone",
    preview: "linear-gradient(135deg, #757575 0%, #616161 50%, #9e9e9e 100%)",
    material: { roughness: 0.95, metalness: 0.0 },
    fn: (fr, fc) => {
      const shades = ["#7a7a7a", "#696969", "#5a5a5a", "#8a8a8a", "#6b6b6b"];
      // Pseudo-random but deterministic by position
      return Array.from({ length: 9 }, (_, i) =>
        shades[(i * 3 + fr * 2 + fc) % shades.length]
      );
    },
  },

  // 7. Light / Lamp
  {
    id: "lamp",
    label: "Light",
    preview: "radial-gradient(circle, #ffffff 0%, #fff8a0 40%, #ffd54f 100%)",
    material: { roughness: 0.3, metalness: 0.0, emissiveHex: "#ffe080", emissiveIntensity: 0.8 },
    fn: () => {
      const bright = "#ffffff";
      const glow   = "#fff8c0";
      const warm   = "#ffec80";
      const outer  = "#ffd040";
      return [
        outer, warm,   outer,
        warm,  bright, warm,
        outer, warm,   outer,
      ];
    },
  },

  // 8. Metal
  {
    id: "metal",
    label: "Metal",
    preview: "linear-gradient(135deg, #bdbdbd 0%, #757575 50%, #e0e0e0 100%)",
    material: { roughness: 0.15, metalness: 0.9 },
    fn: (fr) => {
      const silver = "#9090a8";
      const light  = "#c8c8e0";
      const dark   = "#606070";
      const shine  = "#e0e0f0";
      // Horizontal sheen band shifts per face row
      const bandRow = fr % 3;
      return Array.from({ length: 9 }, (_, i) => {
        const r = Math.floor(i / 3);
        if (r === bandRow) return i % 3 === 1 ? shine : light;
        return i % 2 === 0 ? silver : dark;
      });
    },
  },

  // 9. Cloth
  {
    id: "cloth",
    label: "Cloth",
    preview: "repeating-linear-gradient(45deg, #8B6914 0px, #8B6914 4px, #c8a050 4px, #c8a050 8px)",
    material: { roughness: 0.98, metalness: 0.0 },
    fn: (fr, fc) => {
      const a = "#a07830";
      const b = "#705018";
      const c = "#c8a050";
      // Weave: alternating pattern shifted by row+col parity
      return Array.from({ length: 9 }, (_, i) => {
        const r = Math.floor(i / 3);
        const col = i % 3;
        const parity = (r + col + fr + fc) % 3;
        return parity === 0 ? a : parity === 1 ? b : c;
      });
    },
  },
];

export const TEXTURE_MAP = Object.fromEntries(TEXTURES.map((t) => [t.id, t]));

// Determine a cubie's (row, col) position within its Rubik's face (0-2 each).
// matIdx follows BoxGeometry order: 0=+X, 1=-X, 2=+Y, 3=-Y, 4=+Z, 5=-Z
export function cubiePositionInFace(
  lp: { x: number; y: number; z: number },
  matIdx: number
): [number, number] {
  const x = Math.round(lp.x);
  const y = Math.round(lp.y);
  const z = Math.round(lp.z);
  switch (matIdx) {
    case 0: return [1 - y, 1 - z]; // +X
    case 1: return [1 - y, 1 + z]; // -X
    case 2: return [1 + z, 1 + x]; // +Y
    case 3: return [1 - z, 1 + x]; // -Y
    case 4: return [1 - y, 1 + x]; // +Z
    case 5: return [1 - y, 1 - x]; // -Z
    default: return [1, 1];
  }
}
