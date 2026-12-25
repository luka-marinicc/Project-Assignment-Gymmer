import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Edit3,
  ArrowUpRight,
  Activity,
  Flame,
  Clock,
  ArrowRight
} from 'lucide-react';
import { API_BASE_URL } from '../../config/api';

const RANGE_OPTIONS = [
  { label: "7 days", value: "7d" },
  { label: "30 days", value: "30d" },
  { label: "12 months", value: "12m" },
];

export default function HomeScreen() {
  const navigate = useNavigate();
  const [selectedRange, setSelectedRange] = useState("7d");
  const [activityPoints, setActivityPoints] = useState([]);

  const [dashboardStats, setDashboardStats] = useState({
    steps: 0,
    activeMinutes: 0,
  });

  const [trendingRecipes, setTrendingRecipes] = useState([]);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardError, setDashboardError] = useState("");

useEffect(() => {
    const fetchHomeDashboardData = async () => {
      try {
        setLoadingDashboard(true);
        setDashboardError("");

        const token =
          localStorage.getItem("access_token") ||
          localStorage.getItem("token") ||
          localStorage.getItem("authToken");

        if (!token) {
          throw new Error("No authentication token found.");
        }

        const activityResponse = await fetch(
          `${API_BASE_URL}/users/me/activity/history?range=${selectedRange}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!activityResponse.ok) {
          throw new Error("Failed to fetch activity history.");
        }

        const activityData = await activityResponse.json();

        setDashboardStats({
          steps: activityData.total_steps || 0,
          activeMinutes: activityData.total_active_minutes || 0,
        });

        setActivityPoints(activityData.points || []);

        const recipesResponse = await fetch(
          `${API_BASE_URL}/recipes?category=high_protein&page=1&limit=2`
        );

        if (!recipesResponse.ok) {
          throw new Error("Failed to fetch recipes.");
        }

        const recipesData = await recipesResponse.json();
        setTrendingRecipes(recipesData.recipes || []);
      } catch (err) {
        console.error(err);
        setDashboardError("Dashboard data could not be loaded.");
      } finally {
        setLoadingDashboard(false);
      }
    };

    fetchHomeDashboardData();
  }, [selectedRange]);

  const chartValues = activityPoints.map((point) => point.steps || 0);
  const maxSteps = Math.max(...chartValues, 1);

  const chartPoints = activityPoints
    .map((point, index) => {
      const x =
        activityPoints.length > 1
          ? (index / (activityPoints.length - 1)) * 100
          : 50;

      const y = 100 - ((point.steps || 0) / maxSteps) * 75 - 10;

      return `${x},${y}`;
    })
    .join(" ");

  const chartDots = activityPoints
  .map((point, index) => {
    const steps = point.steps || 0;

    if (steps <= 0) return null;

    const x =
      activityPoints.length > 1
        ? (index / (activityPoints.length - 1)) * 100
        : 50;

    const y = 100 - (steps / maxSteps) * 75 - 10;

    return {
      x,
      y,
      date: point.date,
      steps,
    };
  })
  .filter(Boolean);

  const hasActivityData = chartValues.some((value) => value > 0);

  return (
    <div className="flex flex-col w-full min-h-full flex-shrink-0 bg-white font-sans text-text p-4 sm:p-6">
      {/* Header Section */}
      <header className="flex-shrink-0 flex flex-wrap items-center justify-between mb-5 gap-4">
        <div>
          <h1 className="text-xl font-semibold mb-3">Dashboard</h1>

          <div className="inline-flex rounded-lg border border-line bg-white shadow-sm p-0.5">
            {RANGE_OPTIONS.map((tab) => (
              <button
                key={tab.value}
                onClick={() => setSelectedRange(tab.value)}
                aria-pressed={selectedRange === tab.value}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  selectedRange === tab.value
                    ? "bg-background text-text shadow-sm"
                    : "text-text-muted hover:text-text"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 self-end">
          <div className="flex items-center gap-2 px-3 py-1.5 border border-line rounded-lg shadow-sm text-xs font-medium text-text bg-white">
            <Calendar className="w-3.5 h-3.5 text-text-muted" />
            {selectedRange === "7d" && "Last 7 days"}
            {selectedRange === "30d" && "Last 30 days"}
            {selectedRange === "12m" && "Last 12 months"}
          </div>
        </div>
      </header>

      {dashboardError && (
        <div role="alert" className="mb-4 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {dashboardError}
        </div>
      )}

      {loadingDashboard && (
        <div role="status" className="mb-4 rounded-lg border border-line bg-background px-4 py-3 text-sm text-text-muted">
          Loading dashboard data...
        </div>
      )}

      {/* Activity Chart Section */}
      <div className="flex-shrink-0 border border-line rounded-xl p-5 mb-5 flex flex-col sm:flex-row relative">
        {/* Left: Steps & Chart */}
        <div className="flex-1 min-w-0 sm:pr-6 flex flex-col">
          <div className="mb-2">
            <p className="text-xs font-medium text-text-muted mb-1">Total Steps</p>

            <div className="flex items-baseline gap-2">
              <h2 className="text-2xl font-semibold">
                {dashboardStats.steps.toLocaleString()}
              </h2>

              {dashboardStats.steps > 0 && (
                <span className="text-[10px] font-semibold text-accent-text bg-success-soft px-2 py-0.5 rounded-full">
                  synced
                </span>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-[130px] relative mt-2">
            {activityPoints.length > 0 ? (
              <div className="h-full min-h-[130px] rounded-lg border border-line bg-white relative px-4 pt-2 pb-6">
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-x-4 top-2 bottom-8 w-[calc(100%-2rem)] h-[calc(100%-2.5rem)]"
                >
                  {hasActivityData && (
                    <polyline
                      points={chartPoints}
                      fill="none"
                      stroke="var(--color-accent)"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </svg>

                {/* okrogle pike za dneve, kjer so koraki */}
                <div className="absolute inset-x-4 top-2 bottom-8">
                  {chartDots.map((dot) => (
                    <div
                      key={dot.date}
                      className="absolute w-3 h-3 rounded-full bg-accent border-2 border-white shadow-sm"
                      style={{
                        left: `${dot.x}%`,
                        top: `${dot.y}%`,
                        transform: "translate(-50%, -50%)",
                      }}
                      title={`${dot.steps.toLocaleString()} steps`}
                    />
                  ))}
                </div>

                <div className="absolute bottom-2 left-4 right-4 flex justify-between text-[10px] text-text-muted">
                  {activityPoints.map((point, index) => (
                    <span key={`${point.label}-${index}`}>
                      {selectedRange === "30d" && index % 5 !== 0 ? "" : point.label}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-[130px] items-center justify-center rounded-lg border border-dashed border-line bg-background text-xs text-text-muted">
                No activity data available yet.
              </div>
            )}
          </div>
        </div>

        {/* Right: Sub-stats */}
        <div className="mt-4 pt-4 border-t sm:mt-0 sm:pt-0 sm:border-t-0 sm:w-[200px] flex flex-col justify-between sm:pl-6 sm:border-l border-line">
          <div>
            <p className="text-xs font-medium text-text-muted mb-0.5 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Active Time
            </p>

            <div className="flex items-baseline gap-2">
              <h3 className="text-lg font-semibold">
                {dashboardStats.activeMinutes}
                <span className="text-xs font-normal text-text-muted"> min</span>
              </h3>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="flex-shrink-0 mb-5">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold">Quick Actions</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            onClick={() => navigate("/dashboard/activity")}
            className="flex items-center gap-3 p-3 border border-line rounded-2xl hover:border-muted hover:shadow-sm transition-all bg-white text-left group cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg border border-line flex items-center justify-center flex-shrink-0 bg-white group-hover:bg-background">
              <Activity className="w-4 h-4 text-text-muted" />
            </div>

            <div>
              <h4 className="text-xs font-semibold text-text">
                View Activity
              </h4>
              <p className="text-[10px] text-text-muted mt-0.5">
                See your synced steps and active time
              </p>
            </div>
          </button>

          <button
            onClick={() => navigate("/dashboard/nutrition")}
            className="flex items-center gap-3 p-3 border border-line rounded-2xl hover:border-muted hover:shadow-sm transition-all bg-white text-left group cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg border border-line flex items-center justify-center flex-shrink-0 bg-white group-hover:bg-background">
              <Edit3 className="w-4 h-4 text-text-muted" />
            </div>

            <div>
              <h4 className="text-xs font-semibold text-text">
                Add a Meal
              </h4>
              <p className="text-[10px] text-text-muted mt-0.5">
                Track your calories and macros
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* Bottom Split Section */}
      <div className="flex-1 flex gap-6">
        {/* Trending Recipes */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex items-center justify-between mb-2 flex-shrink-0">
            <h3 className="text-xs font-semibold">Trending Recipes</h3>

            <button
              onClick={() => navigate("/dashboard/recipes")}
              className="min-h-6 flex items-center gap-1 text-[10px] font-semibold text-accent-text hover:text-text transition-colors group cursor-pointer"
            >
              All recipes
              <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform duration-200" />
            </button>
          </div>

          <div className="flex-1 rounded-2xl border border-line bg-white overflow-hidden">
            {trendingRecipes.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 h-full">
                {trendingRecipes.map((recipe) => (
                  <button
                    key={recipe.id}
                    onClick={() => navigate("/dashboard/recipes")}
                    className="group flex flex-col text-left overflow-hidden rounded-2xl border border-line bg-white hover:border-accent hover:shadow-sm transition-all cursor-pointer"
                  >
                    <div className="h-72 w-full overflow-hidden bg-background">
                      <img
                        src={recipe.image_url}
                        alt={recipe.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    </div>

                    <div className="p-3 flex-1">
                      <p className="text-[10px] font-semibold text-accent-text mb-1">
                        High Protein • Recipe
                      </p>

                      <div className="flex items-start justify-between gap-3">
                        <h4 className="text-sm font-semibold text-text line-clamp-2">
                          {recipe.title}
                        </h4>

                        <ArrowUpRight className="w-3.5 h-3.5 text-text-muted group-hover:text-accent-text flex-shrink-0 mt-0.5" />
                      </div>

                      <div className="flex flex-wrap gap-2 mt-3">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-warning-soft border border-warning/30 text-[10px] font-medium text-warning-text">
                          <Flame className="w-3 h-3" />
                          {recipe.nutritional_values?.calories ?? 0} kcal
                        </span>

                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-success-soft border border-accent/20 text-[10px] font-medium text-accent-text">
                          <Activity className="w-3 h-3" />
                          {recipe.nutritional_values?.protein_g ?? 0}g Pro
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-6">
                <p className="text-sm font-semibold text-text">
                  No trending recipes yet.
                </p>

                <p className="text-xs text-text-muted mt-1">
                  Recipes will appear here once real recipe data is available.
                </p>

                <button
                  onClick={() => navigate("/dashboard/recipes")}
                  className="mt-4 min-h-6 flex items-center gap-1 text-xs font-semibold text-accent-text hover:text-text transition-colors cursor-pointer"
                >
                  Browse recipes
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
