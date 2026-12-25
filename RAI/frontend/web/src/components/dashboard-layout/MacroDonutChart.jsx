import { Chart as ChartJS, ArcElement, Tooltip as ChartTooltip, Legend } from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import { roundAmount } from '../../lib/nutrition';

ChartJS.register(ArcElement, ChartTooltip, Legend);

export default function MacroDonutChart({ summary }) {
  const macroData = [
    { name: 'Protein', value: summary.total_protein_g, color: '#ef4444' },
    { name: 'Carbs', value: summary.total_carbs_g, color: '#eab308' },
    { name: 'Fats', value: summary.total_fat_g, color: '#3b82f6' },
  ];

  return (
    <div className="bg-white border border-line rounded-2xl p-5 flex flex-col justify-between">
      <h3 className="text-sm font-semibold mb-2">Macro Breakdown</h3>
      
      {summary.entry_count === 0 ? (
        <div className="flex-1 min-h-[200px] flex items-center justify-center rounded-lg border border-dashed border-line bg-background text-sm font-semibold text-text">
          Nothing logged
        </div>
      ) : (
      <>
      <div className="flex-1 relative min-h-[200px] flex items-center justify-center">
        <div className="w-[170px] h-[170px] relative">
          <Doughnut 
            data={{
              labels: ['Protein', 'Carbs', 'Fats'],
              datasets: [{
                data: macroData.map((macro) => macro.value),
                backgroundColor: macroData.map((macro) => macro.color),
                borderWidth: 0,
                cutout: '80%',
              }]
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              cutout: '80%'
            }}
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none mt-1">
            <span className="text-2xl font-bold text-text">{roundAmount(summary.total_calories).toLocaleString('en-US')}</span>
            <span className="text-[10px] font-semibold text-text-muted uppercase">Kcal Total</span>
          </div>
        </div>
      </div>
      
      <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-line">
        {macroData.map((macro, idx) => (
          <div key={idx} className="flex flex-col items-center text-center">
            <div className="flex items-center gap-1.5 mb-1">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: macro.color }}></div>
              <span className="text-[10px] font-semibold text-text-muted">{macro.name}</span>
            </div>
            <span className="text-sm font-bold">{roundAmount(macro.value)}g</span>
          </div>
        ))}
      </div>
      </>
      )}
    </div>
  );
}