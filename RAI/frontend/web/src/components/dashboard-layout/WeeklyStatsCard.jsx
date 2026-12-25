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

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

export default function WeeklyStatsCard({ weeklyData, totalHoursDisplay, onViewReport }) {
  const daysOfWeek = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const values = daysOfWeek.map(day => weeklyData?.[day] || 0);
  const hasActivityData = values.some(value => Number(value) > 0);

  const chartData = {
    labels: daysOfWeek,
    datasets: [
      {
        label: 'Active Time (min)',
        data: values,
        backgroundColor: (context) => {
          const value = context.dataset.data[context.dataIndex];
          return value >= 60 ? cssColor('accent') : `${cssColor('accent')}66`;
        },
        hoverBackgroundColor: `${cssColor('accent')}cc`,
        borderRadius: 4,
        borderSkipped: false,
        barPercentage: 0.6,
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
          label: (context) => {
            const val = context.raw;
            if (val >= 60) return `${Math.floor(val / 60)}h ${val % 60}m`;
            return `${val}m`;
          },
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
        max: Math.max(...values, 140) + 20,
      },
    },
    animation: { duration: 1000, easing: 'easeOutQuart' },
  };

  return (
    <div className="border border-line rounded-2xl p-5 bg-white shadow-sm flex-shrink-0">
      <div className="flex justify-between items-end mb-4">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted mb-1">
            Active Time
          </h3>
          <div className="flex items-baseline gap-2">
            <h2 className="text-2xl font-bold text-text">
              {totalHoursDisplay}
              <span className="text-sm font-normal text-text-muted ml-1">hrs</span>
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

      <div className="text-[10px] text-text-muted border-b border-line border-dashed pb-2 mb-4">
        <span>Target: 60m/day</span>
      </div>

      <div className="h-32 w-full relative">
        {hasActivityData ? (
          <Bar data={chartData} options={chartOptions} />
        ) : (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-line bg-background text-center">
            <div>
              <p className="text-xs font-semibold text-text">No activity data yet.</p>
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