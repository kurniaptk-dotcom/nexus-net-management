import { Link } from "react-router-dom";
import { ArrowUpRight, ArrowDownRight } from "lucide-react";

export const PIE_COLORS = ["#0D1B4A", "#F59E0B", "#F97316", "#10B981", "#6366F1", "#EC4899"];

export function StatCard({ icon: Icon, label, value, subtext, changeType = "up", bgColor, href }) {
  const content = (
    <div className="bg-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 2xl:p-5 border border-slate-200/80 hover:border-slate-300 hover:shadow-lg hover:shadow-slate-900/5 transition-all duration-300 group cursor-pointer relative overflow-hidden h-full flex flex-col justify-between active:scale-[0.98]">
      <div className="flex items-start justify-between gap-1.5 sm:gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-[10px] sm:text-[11px] 2xl:text-xs font-bold text-slate-500 uppercase tracking-wider leading-tight line-clamp-1" title={label}>{label}</p>
          <p className="text-lg sm:text-2xl 2xl:text-3xl font-black text-slate-900 mt-0.5 sm:mt-1 tracking-tight truncate" title={String(value)}>{value}</p>
          {subtext && (
            <div
              className={`inline-flex items-center gap-1 mt-1.5 sm:mt-2 text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded-full max-w-full ${
                changeType === "up"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                  : changeType === "down"
                  ? "bg-rose-50 text-rose-700 border border-rose-200/70"
                  : "bg-slate-50 text-slate-600 border border-slate-200"
              }`}
            >
              {changeType === "up" ? (
                <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              ) : changeType === "down" ? (
                <ArrowDownRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              ) : null}
              <span className="truncate">{subtext}</span>
            </div>
          )}
        </div>
        <div
          className={`w-9 h-9 sm:w-11 sm:h-11 2xl:w-12 2xl:h-12 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0 ${bgColor} group-hover:scale-105 shadow-md shadow-slate-900/10 transition-transform duration-300 ring-2 ring-white`}
        >
          <Icon className="w-4 h-4 sm:w-5 sm:h-5 2xl:w-6 2xl:h-6 text-white" />
        </div>
      </div>
    </div>
  );

  return href ? <Link to={href} className="block h-full">{content}</Link> : content;
}

export const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-[#0D1B4A] text-white px-4 py-3 rounded-xl shadow-xl text-sm border border-white/10">
        <p className="font-bold mb-1.5 text-gray-200 border-b border-white/10 pb-1">{label}</p>
        {payload.map((item, i) => (
          <p key={i} className="text-white/80 text-xs py-0.5 flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: item.stroke || item.color || item.fill }}
              />
              <span>{item.name}:</span>
            </span>
            <span className="font-bold text-white text-sm">{item.value}</span>
          </p>
        ))}
      </div>
    );
  }
  return null;
};
