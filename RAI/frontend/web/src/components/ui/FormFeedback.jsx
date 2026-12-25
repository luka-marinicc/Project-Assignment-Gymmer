import { motion, AnimatePresence } from "framer-motion";
import { AlertCircle, CheckCircle } from "lucide-react";

const animation = {
  initial: { opacity: 0, y: -10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, height: 0 },
  className: "mb-6",
};

// The live regions stay mounted so that screen readers announce text added to them.
export default function FormFeedback({ error, success }) {
  return (
    <>
      <div role="alert">
        <AnimatePresence>
          {error && (
            <motion.div {...animation}>
              <div className="bg-danger-soft border border-danger/50 text-danger-text p-4 rounded-xl text-sm flex items-center gap-3 shadow-sm">
                <AlertCircle className="h-5 w-5 flex-shrink-0" /><span>{error}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div role="status">
        <AnimatePresence>
          {success && (
            <motion.div {...animation}>
              <div className="bg-success-soft border border-accent/50 text-accent-text p-4 rounded-xl text-sm flex items-center gap-3 shadow-sm">
                <CheckCircle className="h-5 w-5 flex-shrink-0" /><span>{success}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
