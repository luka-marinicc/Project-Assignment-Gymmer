import { useState, useEffect, useCallback, useRef } from "react";
import { useOutletContext } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import AddFoodModal from "./AddFoodModal";
import MacroOverview from "./MacroOverview";
import WeeklyTrendsChart from "./WeeklyTrendsChart";
import MacroDonutChart from "./MacroDonutChart";
import MealDiary from "./MealDiary";
import { API_BASE_URL } from "../../config/api";
import { NETWORK_ERROR, getApiErrorMessage } from "../../lib/apiErrors";

// Resolves to { data } or { error, status } so each section can fail on its own.
const requestJson = async (path) => {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      headers: { "Authorization": `Bearer ${localStorage.getItem('access_token')}` },
    });
    if (!response.ok) {
      return { status: response.status, error: await getApiErrorMessage(response) };
    }
    return { data: await response.json() };
  } catch (err) {
    console.error("Nutrition request failed:", err);
    return { error: NETWORK_ERROR };
  }
};

function LoadError({ title, message, onRetry }) {
  return (
    <div role="alert" className="h-full min-h-[220px] flex flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 p-6 text-center">
      <p className="text-sm font-semibold text-[#2b2b2b]">{title}</p>
      <p className="mt-1 text-sm text-red-700">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-[#2b2b2b] hover:bg-gray-50 transition-colors cursor-pointer"
      >
        Try again
      </button>
    </div>
  );
}

// Local calendar date; toISOString() would give the UTC date.
const toDateString = (date) =>
  [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

const parseDate = (dateString) => {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const shiftDate = (dateString, days) => {
  const date = parseDate(dateString);
  date.setDate(date.getDate() + days);
  return toDateString(date);
};

export default function NutritionMealsPage() {
  const { onSessionExpired } = useOutletContext();
  const [daily, setDaily] = useState({});
  const [weekly, setWeekly] = useState({});
  const latestRequest = useRef(0);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedMealType, setSelectedMealType] = useState('breakfast');
  const [selectedDate, setSelectedDate] = useState(() => toDateString(new Date()));

  const fetchData = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setLoading(true);

    const [dailyResult, weeklyResult] = await Promise.all([
      requestJson(`/users/me/dashboard?date=${selectedDate}`),
      requestJson(`/users/me/dashboard/weekly?date=${selectedDate}`),
    ]);

    // A newer date was selected while this request was running.
    if (requestId !== latestRequest.current) return;

    if (dailyResult.status === 401 || weeklyResult.status === 401) {
      onSessionExpired();
      return;
    }

    setDaily(dailyResult);
    setWeekly(weeklyResult);
    setLoading(false);
  }, [onSessionExpired, selectedDate]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const today = toDateString(new Date());
  const diaryTitle =
    selectedDate === today
      ? "Today's Diary"
      : `Diary for ${parseDate(selectedDate).toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        })}`;

  const rawSummary = daily.data?.summary;

  const summary = {
    calories: rawSummary?.total_calories ?? 0,
    protein: rawSummary?.total_protein_g ?? 0,
    carbs: rawSummary?.total_carbs_g ?? 0,
    fat: rawSummary?.total_fat_g ?? 0,
  };

  const mealsArray = daily.data?.meals || [];

  const currentMealData =
    mealsArray.find((meal) => meal.meal_type === selectedMealType) || {
      meal_type: selectedMealType,
      entries: [],
      total_calories: 0,
      total_protein_g: 0,
      total_carbs_g: 0,
      total_fat_g: 0,
      entry_count: 0,
    };

  return (
    <div className="flex flex-col w-full min-h-full flex-shrink-0 bg-[#ffffff] font-sans text-[#2b2b2b] p-4 sm:p-6">
      
      <header className="flex-shrink-0 flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-semibold mb-1">Nutrition & Meals</h1>
          <p className="text-xs text-gray-500">
            Track your daily intake and analyze your macro breakdown.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {selectedDate !== today && (
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className="border border-gray-200 rounded-lg px-3 py-2 text-sm font-medium text-[#2b2b2b] hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Today
            </button>
          )}
          <button
            type="button"
            aria-label="Previous day"
            onClick={() => setSelectedDate(shiftDate(selectedDate, -1))}
            className="border border-gray-200 rounded-lg p-2 text-[#2b2b2b] hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <input
            type="date"
            aria-label="Diary date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-[#2b2b2b] outline-none focus:border-[#00a97f]"
          />
          <button
            type="button"
            aria-label="Next day"
            onClick={() => setSelectedDate(shiftDate(selectedDate, 1))}
            className="border border-gray-200 rounded-lg p-2 text-[#2b2b2b] hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </header>

      {loading ? (
        <div role="status" aria-label="Loading nutrition data" className="flex-1 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-gray-200 border-t-[#00a97f] rounded-full animate-spin" />
        </div>
      ) : daily.error ? (
        <LoadError title="We couldn't load this day" message={daily.error} onRetry={fetchData} />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            <div className="lg:col-span-2 min-w-0 flex flex-col gap-6">
              <MacroOverview summary={summary} />
              {weekly.error ? (
                <LoadError title="We couldn't load the weekly chart" message={weekly.error} onRetry={fetchData} />
              ) : (
                <WeeklyTrendsChart weeklyData={weekly.data} />
              )}
            </div>
            <MacroDonutChart summary={summary} />
          </div>

          <MealDiary 
            title={diaryTitle}
            currentMealData={currentMealData}
            selectedMealType={selectedMealType}
            setSelectedMealType={setSelectedMealType}
            onOpenModal={() => setIsModalOpen(true)}
          />
        </>
      )}

      <AddFoodModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        mealType={selectedMealType}
        selectedDate={selectedDate}
        onSessionExpired={onSessionExpired}
        onFoodAdded={fetchData}
      />
    </div>
  );
}