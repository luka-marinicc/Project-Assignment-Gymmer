import { motion } from "framer-motion";
import Navigation from "../ui/Navigation";

export default function RunningPage() {
  return (
    <div className="relative min-h-screen w-full flex flex-col items-center bg-sidebar overflow-x-hidden">
      <Navigation />
      {/* Main Content Layout */}
      <div className="flex flex-col lg:flex-row items-center justify-between w-full max-w-[1500px] px-8 lg:px-16 pt-32 lg:pt-0 min-h-screen flex-1 gap-12 lg:gap-16">
        
        {/* Left Column: Phone Image */}
        <motion.div 
          initial={{ x: -50, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 1, ease: "easeOut", delay: 0.2 }}
          className="w-full flex justify-center lg:justify-start flex-1 pb-16 lg:pb-0 order-2 lg:order-1"
        >
          <img src="/images/phoneSteps.svg" alt="Running App Interface" className="w-full max-w-[1000px] lg:max-w-[1000px] h-auto object-contain drop-shadow-[0_20px_40px_rgba(0,0,0,0.6)]" draggable="false" />
        </motion.div>

        {/* Right Column: Text Content */}
        <motion.div 
          initial={{ x: 50, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 1, ease: "easeOut", delay: 0.4 }}
          className="flex flex-col items-start max-w-2xl w-full z-10 order-1 lg:order-2"
        >
          <h1 className="text-text-on-dark text-[60px] sm:text-[80px] md:text-[100px] lg:text-[110px] leading-[0.9] tracking-wide m-0 uppercase" style={{ fontFamily: "'Anton', sans-serif" }}>
            TRACK YOUR<br />ACTIVITY
          </h1>
          <p className="text-muted text-lg sm:text-xl mt-6 leading-relaxed" style={{ fontFamily: "'Anonymous Pro', monospace" }}>
            See live distance, average pace, and time while you walk or run with the mobile app. Your steps, distance, and active time then appear on your web dashboard.
          </p>
        </motion.div>
      </div>
    </div>
  );
}