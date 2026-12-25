import { Flame, Beef, Wheat, Droplet } from 'lucide-react';
import { getTargetStatus, getTargetStatusText, roundAmount } from '../../lib/nutrition';

const STATUS_STYLES = {
  missing: { card: 'bg-white', text: 'text-text-muted', bar: 'bg-text-muted' },
  inProgress: { card: 'bg-white', text: 'text-text', bar: 'bg-text-muted' },
  onTarget: { card: 'bg-success-soft', text: 'text-accent-text', bar: 'bg-accent-text' },
  above: { card: 'bg-warning-soft', text: 'text-warning-text', bar: 'bg-warning-text' },
};

export default function MacroOverview({ dashboard, isToday }) {
  const { summary, targets, remaining, progress } = dashboard;
  // An empty past or future day has no data; an empty today is a real zero so far.
  const nothingLogged = summary.entry_count === 0 && !isToday;

  const macros = [
    { label: "Calories", value: summary.total_calories, target: targets?.calorie_target, remaining: remaining?.calories, percent: progress?.calories_percent, unit: " kcal", icon: Flame, color: "text-warning-text", bg: "bg-warning-soft" },
    { label: "Protein", value: summary.total_protein_g, target: targets?.protein_target_g, remaining: remaining?.protein_g, percent: progress?.protein_percent, unit: "g", icon: Beef, color: "text-danger", bg: "bg-danger-soft" },
    { label: "Carbs", value: summary.total_carbs_g, target: targets?.carbs_target_g, remaining: remaining?.carbs_g, percent: progress?.carbs_percent, unit: "g", icon: Wheat, color: "text-warning-text", bg: "bg-warning-soft" },
    { label: "Fats", value: summary.total_fat_g, target: targets?.fat_target_g, remaining: remaining?.fat_g, percent: progress?.fat_percent, unit: "g", icon: Droplet, color: "text-blue-500", bg: "bg-blue-50" }
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-4">
      {macros.map((macro) => {
        const styles = STATUS_STYLES[nothingLogged ? 'missing' : getTargetStatus(macro.percent)];

        return (
          <div key={macro.label} className={`${styles.card} border border-line rounded-2xl p-4 flex flex-col hover:shadow-sm transition-shadow`}>
            <div className="flex items-center gap-3 mb-3">
              <div className={`p-2 rounded-lg ${macro.bg}`}>
                <macro.icon className={`h-4 w-4 ${macro.color}`} strokeWidth={2.5} />
              </div>
              <p className="text-xs font-semibold text-text-muted uppercase tracking-wider">{macro.label}</p>
            </div>
            <p className="flex flex-wrap items-baseline gap-x-1">
              <span className="text-2xl font-bold">
                {nothingLogged ? '--' : roundAmount(macro.value).toLocaleString('en-US')}
              </span>
              <span className="text-sm font-medium text-text-muted">
                {macro.target > 0 && `/ ${macro.target.toLocaleString('en-US')}`}{macro.unit}
              </span>
            </p>
            {macro.target > 0 && (
              <div aria-hidden="true" className="mt-3 h-1.5 rounded-full bg-line overflow-hidden">
                <div className={`h-full rounded-full ${styles.bar}`} style={{ width: `${Math.min(macro.percent ?? 0, 100)}%` }} />
              </div>
            )}
            <p className={`mt-2 text-xs font-semibold ${styles.text}`}>
              {nothingLogged
                ? 'Nothing logged'
                : getTargetStatusText(macro.percent, macro.remaining, macro.unit, isToday)}
            </p>
          </div>
        );
      })}
    </div>
  );
}
