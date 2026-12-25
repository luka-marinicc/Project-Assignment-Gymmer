import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Utensils } from 'lucide-react';

export default function MealDiary({ title, currentMealData, selectedMealType, setSelectedMealType, onOpenModal, addItemRef }) {
  const meals = ['breakfast', 'lunch', 'dinner', 'snack', 'unspecified'];

  return (
    <div className="flex-1 flex flex-col min-h-[300px]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-sm font-semibold">{title}</h2>

        <div className="flex max-w-full overflow-x-auto rounded-lg border border-line bg-white shadow-sm p-0.5">
          {meals.map((m) => (
            <button
              key={m}
              onClick={() => setSelectedMealType(m)}
              aria-pressed={selectedMealType === m}
              className={`flex-shrink-0 px-4 py-1.5 text-xs font-medium rounded-lg transition-colors capitalize focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sidebar ${
                selectedMealType === m
                  ? 'bg-accent text-text shadow-sm'
                  : 'text-text-muted hover:text-text hover:bg-background'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 bg-white border border-line rounded-2xl p-4 sm:p-5 flex flex-col min-h-0 relative">
        <div className="flex justify-between items-center gap-3 mb-5 pb-4 border-b border-line">
          <div>
            <h4 className="text-lg font-bold capitalize text-text flex items-center gap-2">
              {selectedMealType}
              <span className="text-xs font-medium bg-background text-text-muted px-2 py-0.5 rounded-full">
                {Math.round(currentMealData?.total_calories || 0)} kcal
              </span>
            </h4>
          </div>

          <button
            ref={addItemRef}
            onClick={onOpenModal}
            className="flex-shrink-0 flex items-center gap-2 bg-white border border-line text-text px-4 py-2 rounded-lg font-semibold text-xs hover:border-muted hover:bg-background transition-all cursor-pointer shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" /> Add Item
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-2">
          <AnimatePresence>
            {currentMealData?.entries?.length > 0 ? (
              currentMealData.entries.map((entry, idx) => {
                const foodName =
                  entry.food?.name ||
                  entry.food_name ||
                  entry.name ||
                  'Food item';

                const calories = entry.calories ?? entry.total_calories ?? 0;
                const protein = entry.protein_g ?? entry.total_protein_g ?? 0;
                const carbs = entry.carbs_g ?? entry.total_carbs_g ?? 0;
                const fat = entry.fat_g ?? entry.total_fat_g ?? 0;

                return (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    key={entry.id || idx}
                    className="flex justify-between items-center gap-3 bg-white p-3.5 rounded-lg border border-line hover:border-line hover:shadow-sm transition-all group"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-background flex items-center justify-center flex-shrink-0 group-hover:bg-success-soft transition-colors">
                        <Utensils className="h-4 w-4 text-text-muted group-hover:text-accent-text" />
                      </div>

                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-text group-hover:text-accent-text transition-colors">
                          {foodName}
                        </p>

                        <div className="flex items-center gap-2 mt-0.5">
                          <p className="text-[11px] text-text-muted font-medium">
                            {entry.quantity_g}g
                          </p>

                          <span className="w-1 h-1 rounded-full bg-muted"></span>

                          <p className="text-[10px] text-text-muted">
                            P: {Math.round(protein)}g • C: {Math.round(carbs)}g • F:{' '}
                            {Math.round(fat)}g
                          </p>
                        </div>
                      </div>
                    </div>

                    <span className="flex-shrink-0 font-bold text-sm text-text">
                      {Math.round(calories)}{' '}
                      <span className="text-xs font-normal text-text-muted">kcal</span>
                    </span>
                  </motion.div>
                );
              })
            ) : (
              <div className="h-full min-h-[150px] flex flex-col items-center justify-center text-text-muted bg-background/50 rounded-xl border border-dashed border-line">
                <Utensils className="h-6 w-6 mb-2 opacity-40" />
                <p className="text-xs font-medium">
                  No food logged for {selectedMealType} yet.
                </p>
              </div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}