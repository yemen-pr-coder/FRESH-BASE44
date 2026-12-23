import { useState } from "react";
import { formatSar } from "@/lib/money";

export function SalesTrendChart({ series = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!series.length) {
    return (
      <div className="h-56 grid place-items-center text-sm text-muted-foreground">
        لا توجد بيانات مبيعات للفترة المختارة.
      </div>
    );
  }

  const maxSales = Math.max(100, ...series.map((d) => Number(d.salesHalalas || 0)));
  const width = 720;
  const height = 220;
  const padX = 20;
  const padY = 20;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;
  const barGap = 4;
  const barW = Math.max(4, (chartW - barGap * (series.length - 1)) / series.length);

  const activePoint = hoveredIdx !== null ? series[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 min-h-[24px] text-xs">
        <span className="text-muted-foreground">المبيعات اليومية (ر.س)</span>
        {activePoint ? (
          <span className="font-semibold text-primary tabular-nums">
            {activePoint.date} · {formatSar(activePoint.salesHalalas)} ({activePoint.ordersCount} طلب)
          </span>
        ) : (
          <span className="text-muted-foreground">مرر المؤشر فوق الأعمدة لعرض التفاصيل</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[460px] h-56 select-none"
          role="img"
          aria-label="رسم بياني للمبيعات اليومية"
        >
          {/* Baseline */}
          <line
            x1={padX}
            y1={height - padY}
            x2={width - padX}
            y2={height - padY}
            stroke="hsl(var(--border))"
            strokeWidth="1"
          />
          <line
            x1={padX}
            y1={padY}
            x2={width - padX}
            y2={padY}
            stroke="hsl(var(--border))"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <line
            x1={padX}
            y1={padY + chartH / 2}
            x2={width - padX}
            y2={padY + chartH / 2}
            stroke="hsl(var(--border))"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {series.map((d, idx) => {
            const val = Number(d.salesHalalas || 0);
            const h = Math.max(val > 0 ? 6 : 2, Math.round((val / maxSales) * chartH));
            const x = padX + idx * (barW + barGap);
            const y = height - padY - h;
            const isHovered = hoveredIdx === idx;
            return (
              <g
                key={d.date}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx={Math.min(4, barW / 2)}
                  fill={isHovered ? "hsl(var(--action))" : "hsl(var(--primary))"}
                  opacity={val > 0 ? (isHovered ? 1 : 0.85) : 0.22}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
