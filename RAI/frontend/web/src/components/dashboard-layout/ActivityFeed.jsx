import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, Dumbbell, Clock, Flame, Share2, User, Footprints, Route } from 'lucide-react';

export default function ActivityFeed({ activities, userData, onViewDetails }) {
  return (
    <div className="space-y-4">
      <h3 className="text-xs font-semibold text-text uppercase tracking-wider mb-2">
        Recent Activities
      </h3>

      <AnimatePresence>
        {activities.map(activity => (
          <motion.div
            key={activity.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="border border-line rounded-2xl bg-white shadow-sm overflow-hidden flex flex-col"
          >
            <div className="p-4 flex justify-between items-start pb-3">
              <div className="flex items-center gap-3">
                {userData?.profileImage ? (
                  <img
                    src={userData.profileImage}
                    alt={userData.username}
                    className="w-10 h-10 rounded-full border border-line object-cover flex-shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-background flex items-center justify-center border border-line flex-shrink-0">
                    <User className="w-5 h-5 text-text-muted" />
                  </div>
                )}

                <div>
                  <h4 className="text-sm font-semibold text-text">
                    {userData?.username || "You"}{" "}
                    <span className="font-normal text-text-muted text-xs">
                      synced daily activity
                    </span>
                  </h4>
                  <p className="text-[10px] text-text-muted mt-0.5 flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> {activity.date}
                  </p>
                </div>
              </div>

            </div>

            <div className="px-4 pb-2">
              <h3 className="text-base font-semibold mb-2 flex items-center gap-2">
                {activity.title}
                {activity.feeling && (
                  <span className="text-lg" title="Feeling">
                    {activity.feeling}
                  </span>
                )}
              </h3>

              <div className="flex flex-wrap gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-line text-xs font-medium text-text">
                  <Dumbbell className="w-3.5 h-3.5 text-accent-text" /> {activity.type}
                </span>

                {activity.steps > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-line text-xs font-medium text-text">
                    <Footprints className="w-3.5 h-3.5 text-accent-text" />{" "}
                    {activity.steps.toLocaleString()} steps
                  </span>
                )}

                {activity.distance_meters > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-line text-xs font-medium text-text">
                    <Route className="w-3.5 h-3.5 text-accent-text" />{" "}
                    {(activity.distance_meters / 1000).toFixed(2)} km
                  </span>
                )}

                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-line text-xs font-medium text-text">
                  <Clock className="w-3.5 h-3.5 text-accent-text" /> {activity.duration}
                </span>

                {activity.calories > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background border border-line text-xs font-medium text-text">
                    <Flame className="w-3.5 h-3.5 text-danger-text" />{" "}
                    {activity.calories} kcal
                  </span>
                )}
              </div>

              {activity.description && (
                <p className="text-sm text-text-muted leading-relaxed mb-4">
                  {activity.description}
                </p>
              )}
            </div>

            {activity.image && (
              <div className="w-full h-64 bg-background border-y border-line overflow-hidden relative group">
                <img
                  src={activity.image}
                  alt="Workout"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
              </div>
            )}

            <div className="px-4 py-3 bg-background flex items-center justify-between border-t border-line">
              <button
                onClick={() => onViewDetails(activity)}
                className="min-h-6 text-xs font-semibold text-accent-text hover:text-text transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                View Details
              </button>

              {activity.shared && (
                <span className="text-[10px] flex items-center gap-1 text-text-muted font-medium bg-white px-2 py-1 rounded border border-line">
                  <Share2 className="w-3 h-3" /> Shared
                </span>
              )}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}