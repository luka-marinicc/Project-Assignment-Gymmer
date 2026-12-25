import { motion, AnimatePresence } from 'framer-motion';
import { X, Calendar, Dumbbell, Clock, Flame, Footprints, Route } from 'lucide-react';
import Dialog from '../ui/Dialog';

export default function ActivityDetailsModal({ activity, onClose }) {
  return (
    <AnimatePresence>
      {activity && (
        <Dialog label={activity.title} onClose={onClose}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {activity.image && (
                <div className="w-full h-48 bg-background relative">
                  <img
                    src={activity.image}
                    alt="Workout"
                    className="w-full h-full object-cover"
                  />
                  <button
                    onClick={onClose}
                    aria-label="Close"
                    className="absolute top-4 right-4 bg-black/50 text-white rounded-full p-3 hover:bg-black/80 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
  
              <div className="p-6 overflow-y-auto">
                {!activity.image && (
                  <div className="flex justify-end mb-2">
                    <button
                      onClick={onClose}
                      aria-label="Close"
                      className="p-3 -m-3 text-text-muted hover:text-text cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                )}
  
                <h2 className="text-2xl font-bold text-text mb-1 flex items-center gap-2">
                  {activity.title}
                  {activity.feeling && <span>{activity.feeling}</span>}
                </h2>
  
                <p className="text-xs text-text-muted mb-6 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> {activity.date}
                </p>
  
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
                  <div className="bg-background p-3 rounded-lg border border-line flex flex-col items-center justify-center">
                    <Dumbbell className="w-5 h-5 text-accent-text mb-1" />
                    <span className="text-xs text-text-muted">Type</span>
                    <span className="text-sm font-semibold">{activity.type}</span>
                  </div>
  
                  <div className="bg-background p-3 rounded-lg border border-line flex flex-col items-center justify-center">
                    <Footprints className="w-5 h-5 text-accent-text mb-1" />
                    <span className="text-xs text-text-muted">Steps</span>
                    <span className="text-sm font-semibold">
                      {(activity.steps || 0).toLocaleString()}
                    </span>
                  </div>
  
                  <div className="bg-background p-3 rounded-lg border border-line flex flex-col items-center justify-center">
                    <Route className="w-5 h-5 text-accent-text mb-1" />
                    <span className="text-xs text-text-muted">Distance</span>
                    <span className="text-sm font-semibold">
                      {activity.distance_meters
                        ? `${(activity.distance_meters / 1000).toFixed(2)} km`
                        : "0 km"}
                    </span>
                  </div>
  
                  <div className="bg-background p-3 rounded-lg border border-line flex flex-col items-center justify-center">
                    <Clock className="w-5 h-5 text-accent-text mb-1" />
                    <span className="text-xs text-text-muted">Duration</span>
                    <span className="text-sm font-semibold">{activity.duration}</span>
                  </div>
  
                  <div className="bg-background p-3 rounded-lg border border-line flex flex-col items-center justify-center">
                    <Flame className="w-5 h-5 text-danger-text mb-1" />
                    <span className="text-xs text-text-muted">Calories</span>
                    <span className="text-sm font-semibold">
                      {activity.calories || 0}
                    </span>
                  </div>
                </div>
  
                <div>
                  <h4 className="text-xs font-semibold text-text uppercase tracking-wider mb-2">
                    Workout Notes
                  </h4>
                  <p className="text-sm text-text-muted leading-relaxed bg-background p-4 rounded-lg border border-line">
                    {activity.description || "No notes provided for this session."}
                  </p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </Dialog>
      )}
    </AnimatePresence>
  );
}