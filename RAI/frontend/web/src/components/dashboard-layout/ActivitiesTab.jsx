import { useEffect, useState } from 'react';
import ActivityFeed from './ActivityFeed';
import WeeklyStatsCard from './WeeklyStatsCard';
import ActivityDetailsModal from './ActivityDetailsModal';
import WeeklyReportModal from './WeeklyReportModal';
import { API_BASE_URL } from '../../config/api';

const getTodayShortName = () => {
  return new Date().toLocaleDateString("en-US", { weekday: "short" });
};

export default function ActivitiesTab({ userData }) {
  const [viewingActivity, setViewingActivity] = useState(null);
  const [isViewingReport, setIsViewingReport] = useState(false);

  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");

  const [weeklyData, setWeeklyData] = useState({
    Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0
  });

  const [activities, setActivities] = useState([]);

  const fetchTodayActivity = async () => {
    try {
      setActivityLoading(true);
      setActivityError("");

      const token = localStorage.getItem("access_token");

      const response = await fetch(`${API_BASE_URL}/users/me/activity/`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error("Failed to fetch activity.");
      }

      const data = await response.json();

      const today = getTodayShortName();

      setWeeklyData((prev) => ({
        ...prev,
        [today]: data.active_minutes || 0,
      }));

      if ((data.steps || 0) > 0 || (data.distance_meters || 0) > 0 || (data.active_minutes || 0) > 0) {
        setActivities([
          {
            id: data.id,
            title: "Daily Steps",
            type: "Steps",
            date: data.date || new Date().toISOString().split("T")[0],
            duration: `${data.active_minutes || 0} min`,
            steps: data.steps || 0,
            distance_meters: data.distance_meters || 0,
            active_minutes: data.active_minutes || 0,
          },
        ]);
      } else {
        setActivities([]);
      }
    } catch (err) {
      console.error(err);
      setActivityError("Activity data could not be loaded.");
    } finally {
      setActivityLoading(false);
    }
  };

  useEffect(() => {
  fetchTodayActivity();
  }, []);

  const totalMinutes = Object.values(weeklyData).reduce((a, b) => a + b, 0);
  const totalHoursDisplay = (totalMinutes / 60).toFixed(1);

  return (
    <div className="flex flex-col w-full h-full bg-[#ffffff] font-sans text-[#2b2b2b] p-6 overflow-hidden relative">
      
      <header className="flex-shrink-0 flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold mb-1">Activities</h1>
          <p className="text-xs text-gray-500">See your synced steps, distance, and active time.</p>
        </div>
      </header>

      {activityError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {activityError}
        </div>
      )}

      {activityLoading && (
        <div className="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-500">
          Loading activity data...
        </div>
      )}

      <div className="flex-1 flex gap-6 overflow-hidden min-h-0">
        <div className="flex-[3] flex flex-col min-h-0 overflow-y-auto custom-scrollbar pr-2 space-y-6 pb-10">
          <ActivityFeed 
            activities={activities} 
            userData={userData} 
            onViewDetails={setViewingActivity} 
          />
        </div>

        <div className="flex-[2] flex flex-col gap-6 min-h-0 overflow-y-auto custom-scrollbar pr-2 pb-10">
          <WeeklyStatsCard 
            weeklyData={weeklyData} 
            totalHoursDisplay={totalHoursDisplay} 
            onViewReport={() => setIsViewingReport(true)} 
          />
        </div>
      </div>

      <ActivityDetailsModal 
        activity={viewingActivity} 
        onClose={() => setViewingActivity(null)} 
      />

      <WeeklyReportModal 
        isOpen={isViewingReport} 
        onClose={() => setIsViewingReport(false)} 
        weeklyData={weeklyData} 
        totalHoursDisplay={totalHoursDisplay} 
      />
    </div>
  );
}