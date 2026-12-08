import { Sun, Moon, Monitor } from "lucide-react";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", label: "فاتح", icon: Sun },
  { value: "dark", label: "داكن", icon: Moon },
  { value: "system", label: "النظام", icon: Monitor },
];

// Three-way theme picker: Light / Dark / System default.
export function ThemeSelector({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="المظهر" className="grid grid-cols-3 gap-2">
      {OPTIONS.map((option) => {
        const Icon = option.icon;
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex flex-col items-center justify-center gap-1 rounded-xl border p-3 min-h-[64px] select-none transition",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-action",
              active ? "border-action bg-action/10 text-action" : "border-border hover:bg-muted"
            )}
          >
            <Icon size={20} />
            <span className="text-xs font-semibold">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}