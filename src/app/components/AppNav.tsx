import { Globe, Box, Archive } from "lucide-react";

export type AppPage = "world" | "editor" | "inventory";

interface AppNavProps {
  activePage: AppPage;
  onChange: (page: AppPage) => void;
}

const TABS: { id: AppPage; label: string; icon: React.ReactNode }[] = [
  { id: "world",     label: "World Builder", icon: <Globe size={13} /> },
  { id: "editor",    label: "Cube Editor",   icon: <Box size={13} /> },
  { id: "inventory", label: "Inventory",     icon: <Archive size={13} /> },
];

export function AppNav({ activePage, onChange }: AppNavProps) {
  const BG     = "#080f1e";
  const BORDER = "rgba(60,140,220,0.18)";

  return (
    <div
      className="absolute top-0 left-0 right-0 flex items-center justify-center z-40 pointer-events-none"
      style={{ height: 48 }}
    >
      <div
        className="flex items-center gap-1 px-1.5 pointer-events-auto"
        style={{
          background: BG,
          border: `1px solid ${BORDER}`,
          borderRadius: 10,
          marginTop: 10,
          boxShadow: "0 4px 24px rgba(0,0,0,0.5)",
        }}
      >
        {TABS.map(({ id, label, icon }) => {
          const active = activePage === id;
          return (
            <button
              key={id}
              onClick={() => onChange(id)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-all"
              style={{
                borderRadius: 7,
                color: active ? "#d0eeff" : "rgba(140,200,255,0.45)",
                background: active ? "rgba(30,100,200,0.3)" : "transparent",
                border: active ? "1px solid rgba(80,160,255,0.3)" : "1px solid transparent",
              }}
            >
              {icon}
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
