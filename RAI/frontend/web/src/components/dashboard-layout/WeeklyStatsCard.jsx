import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { cssColor } from '../../lib/cssColor';
import { formatMinutes, isRecorded } from '../../lib/activity';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

export default function WeeklyStatsCard({ history, onViewReport }) {
  const { points } = history;
  // null leaves a gap for days without a record; a recorded 0 minutes still gets a thin bar.
  const values = points.map((point) => (isRecorded(point) ? point.active_minutes : null));
  const hasActivityData = points.some(isRecorded);

  const chartData = {
    labels: points.map((point) => point.label),
    datasets: [
      {
        label: 'Active Time (min)',
        data: values,
        backgroundColor: cssColor('accent'),
        hoverBackgroundColor: `${cssColor('accent')}cc`,
        borderRadius: 4,
        borderSkipped: false,
        barPercentage: 0.6,
        minBarLength: 3,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: cssColor('text'),
        titleFont: { size: 11, family: 'sans-serif' },
        bodyFont: { size: 12, family: 'sans-serif' },
        padding: 10,
        cornerRadius: 6,
        displayColors: false,
        callbacks: {
          label: (context) => formatMinutes(context.raw),
        },
      },
    },
    scales: {
      x: {
        grid: { display: false, drawBorder: false },
        ticks: { color: cssColor('text-muted'), font: { size: 10 } },
        border: { display: false },
      },
      y: {
        display: false,
        grid: { display: false },
        beginAtZero: true,
      },
    },
    animation: { duration: 1000, easing: 'easeOutQuart' },
  };

  return (
    <div className="border border-line rounded-2xl p-5 bg-white shadow-sm flex-shrink-0">
      <div className="flex justify-between items-end mb-4">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted mb-1">
            Active Time, Last 7 Days
          </h3>
          <div className="flex items-baseline gap-2">
            <h2 className="text-2xl font-bold text-text">
              {hasActivityData ? formatMinutes(history.total_active_minutes) : '--'}
            </h2>
          </div>
        </div>

        <button
          onClick={onViewReport}
          disabled={!hasActivityData}
          className={`min-h-6 text-[10px] font-semibold transition-colors ${
            hasActivityData
              ? 'text-accent-text hover:underline cursor-pointer'
              : 'text-text-muted cursor-not-allowed'
          }`}
        >
          View Report
        </button>
      </div>

      <div className="h-32 w-full relative">
        {hasActivityData ? (
          <Bar
            aria-label={`Active time per day: ${points
              .map((point) => `${point.label} ${isRecorded(point) ? formatMinutes(point.active_minutes) : 'no activity recorded'}`)
              .join(', ')}`}
            data={chartData} options={chartOptions} />
        ) : (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-line bg-background text-center">
            <div>
              <p className="text-xs font-semibold text-text">No activity recorded.</p>
              <p className="mt-1 text-[10px] text-text-muted">
                Synced activity will appear here.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}