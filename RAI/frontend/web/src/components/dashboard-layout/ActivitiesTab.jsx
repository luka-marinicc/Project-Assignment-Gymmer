import { useCallback, useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import ActivityFeed from './ActivityFeed';
import WeeklyStatsCard from './WeeklyStatsCard';
import ActivityDetailsModal from './ActivityDetailsModal';
import WeeklyReportModal from './WeeklyReportModal';
import LoadError from '../ui/LoadError';
import { formatMinutes } from '../../lib/activity';
import { requestJson } from '../../lib/requestJson';

export default function ActivitiesTab() {
  const { userData, onSessionExpired } = useOutletContext();
  const [viewingActivity, setViewingActivity] = useState(null);
  const [isViewingReport, setIsViewingReport] = useState(false);
  const [loading, setLoading] = useState(true);
  const [today, setToday] = useState({});
  const [history, setHistory] = useState({});
  const latestRequest = useRef(0);

  const fetchActivity = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setLoading(true);

    const [todayResult, historyResult] = await Promise.all([
      requestJson('/users/me/activity/'),
      requestJson('/users/me/activity/history?range=7d'),
    ]);

    if (requestId !== latestRequest.current) return;

    if (todayResult.status === 401 || historyResult.status === 401) {
      onSessionExpired();
      return;
    }

    setToday(todayResult);
    setHistory(historyResult);
    setLoading(false);
  }, [onSessionExpired]);

  useEffect(() => {
    fetchActivity();
  }, [fetchActivity]);

  // The API sends no date when nothing was synced today.
  const activities = today.data?.date
    ? [
        {
          ...today.data,
          title: 'Daily Activity',
          duration: formatMinutes(today.data.active_minutes),
        },
      ]
    : [];

  return (
    <div className="flex flex-col w-full min-h-full flex-shrink-0 bg-white font-sans text-text p-4 sm:p-6 relative">
      
      <header className="flex-shrink-0 flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold mb-1">Activities</h1>
          <p className="text-xs text-text-muted">See your synced steps, distance, and active time.</p>
        </div>
      </header>

      {loading ? (
        <div role="status" className="mb-4 rounded-lg border border-line bg-background px-4 py-3 text-sm text-text-muted">
          Loading activity data...
        </div>
      ) : (
        <div className="flex flex-col lg:flex-row gap-6">
          <div className="lg:flex-[3] min-w-0">
            {today.error ? (
              <LoadError title="We couldn't load today's activity" message={today.error} onRetry={fetchActivity} />
            ) : (
              <ActivityFeed 
                activities={activities} 
                userData={userData} 
                onViewDetails={setViewingActivity} 
              />
            )}
          </div>

          <div className="lg:flex-[2] min-w-0">
            {history.error ? (
              <LoadError title="We couldn't load the last 7 days" message={history.error} onRetry={fetchActivity} />
            ) : (
              <WeeklyStatsCard 
                history={history.data} 
                onViewReport={() => setIsViewingReport(true)} 
              />
            )}
          </div>
        </div>
      )}

      <ActivityDetailsModal 
        activity={viewingActivity} 
        onClose={() => setViewingActivity(null)} 
      />

      <WeeklyReportModal 
        isOpen={isViewingReport} 
        onClose={() => setIsViewingReport(false)} 
        history={history.data} 
      />
    </div>
  );
}