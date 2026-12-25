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
    <div className="flex flex-col w-full min-h-full flex-shrink-0 bg-white font-sans text-text p-4 sm:p-6 relative">
      
      <header className="flex-shrink-0 flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold mb-1">Activities</h1>
          <p className="text-xs text-text-muted">See your synced steps, distance, and active time.</p>
        </div>
      </header>

      {activityError && (
        <div role="alert" className="mb-4 rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {activityError}
        </div>
      )}

      {activityLoading && (
        <div role="status" className="mb-4 rounded-lg border border-line bg-background px-4 py-3 text-sm text-text-muted">
          Loading activity data...
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6">
        <div className="lg:flex-[3] min-w-0">
          <ActivityFeed 
            activities={activities} 
            userData={userData} 
            onViewDetails={setViewingActivity} 
          />
        </div>

        <div className="lg:flex-[2] min-w-0">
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