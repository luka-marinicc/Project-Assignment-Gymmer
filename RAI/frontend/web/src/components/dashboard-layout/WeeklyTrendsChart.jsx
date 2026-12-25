import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Tooltip } from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { cssColor } from '../../lib/cssColor';
import { parseDate } from '../../lib/dates';
import { getLoggedAverage } from '../../lib/nutrition';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip);

const formatDate = (date, options) => parseDate(date).toLocaleDateString('en-US', options);

export default function WeeklyTrendsChart({ week, today }) {
  const { days } = week;
  const labels = days.map((day) => formatDate(day.date, { weekday: 'short' }));
  // null leaves a gap for days without entries; a logged 0 kcal still gets a thin bar.
  const chartValues = days.map((day) => (day.entry_count > 0 ? day.total_calories : null));
  const hasChartData = chartValues.some((value) => value !== null);
  const average = getLoggedAverage(days, today);
  const hasMissingDays = days.some((day) => day.entry_count === 0 && day.date < today);
  const shortDate = { month: 'short', day: 'numeric' };

  return (
    <div className="bg-white border border-line rounded-2xl p-5 flex flex-col flex-1 min-h-[220px]">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold">Weekly Calorie Intake</h3>
          <p className="mt-0.5 text-xs text-text-muted">
            {formatDate(week.week_start, shortDate)} – {formatDate(week.week_end, shortDate)}
            {hasMissingDays && hasChartData && '. Days without a bar have nothing logged.'}
          </p>
        </div>
        {average && (
          <span className="text-xs font-medium text-text bg-background px-2 py-1 rounded-full">
            Avg {average.calories.toLocaleString('en-US')} kcal over {average.dayCount} logged {average.dayCount === 1 ? 'day' : 'days'}
          </span>
        )}
      </div>

      <div className="flex-1 min-h-[160px] min-w-0 w-full relative">
        {hasChartData ? (
          <Bar
            aria-label={`Calories per day: ${days
              .map((day, i) => `${labels[i]} ${day.entry_count > 0 ? `${day.total_calories} kcal` : 'nothing logged'}`)
              .join(', ')}`}
            data={{
              labels,
              datasets: [
                {
                  label: 'Calories',
                  data: chartValues,
                  backgroundColor: cssColor('accent'),
                  borderRadius: 4,
                  maxBarThickness: 40,
                  minBarLength: 3,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: {
                  grid: { display: false },
                  border: { display: false },
                  ticks: { font: { size: 10 }, color: cssColor('text-muted') },
                },
                y: {
                  grid: { color: cssColor('background'), drawBorder: false, tickLength: 0 },
                  border: { display: false },
                  ticks: { font: { size: 10 }, color: cssColor('text-muted'), padding: 10 },
                },
              },
            }}
          />
        ) : (
          <div className="flex h-full min-h-[160px] items-center justify-center rounded-lg border border-dashed border-line bg-background text-center">
            <div>
              <p className="text-sm font-semibold text-text">Nothing logged this week.</p>
              <p className="mt-1 text-xs text-text-muted">
                Logged meals will appear in this weekly chart.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}