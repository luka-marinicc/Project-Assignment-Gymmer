import { motion } from "framer-motion";
import Footer from "../layout/Footer";
import Navigation from "../ui/Navigation";

export default function BottomPage() {
  return (
    <div className="relative min-h-screen w-full flex flex-col bg-sidebar overflow-x-hidden text-text-on-dark">
      <Navigation />
      <div className="flex-1 flex flex-col justify-center w-full max-w-[1500px] mx-auto px-8 lg:px-16 pt-32 pb-16">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-16 lg:gap-32 w-full mb-20">
          <motion.div initial={{ x: -50, opacity: 0 }} whileInView={{ x: 0, opacity: 1 }} viewport={{ once: true }} transition={{ duration: 1, ease: "easeOut" }} className="flex flex-col items-start text-left">
            <h1 className="text-text-on-dark text-[40px] sm:text-[50px] lg:text-[60px] leading-none tracking-wider mb-6 uppercase" style={{ fontFamily: "'Anton', sans-serif" }}>
              BROWSE RECIPES
            </h1>
            <p className="text-muted text-lg sm:text-xl leading-relaxed max-w-md" style={{ fontFamily: "'Anonymous Pro', monospace" }}>
              Browse high protein and featured recipes with ingredients, step by step instructions, calories, and protein. Save the ones you like to your collection.
            </p>
          </motion.div>

          <motion.div initial={{ x: 50, opacity: 0 }} whileInView={{ x: 0, opacity: 1 }} viewport={{ once: true }} transition={{ duration: 1, ease: "easeOut", delay: 0.2 }} className="flex flex-col items-start md:items-end text-left md:text-right">
            <h1 className="text-text-on-dark text-[40px] sm:text-[50px] lg:text-[60px] leading-none tracking-wider mb-6 uppercase" style={{ fontFamily: "'Anton', sans-serif" }}>
              TRACK YOUR WORKOUT
            </h1>
            <p className="text-muted text-lg sm:text-xl leading-relaxed max-w-md" style={{ fontFamily: "'Anonymous Pro', monospace" }}>
              Record outdoor workouts with GPS in the mobile app. Follow your steps and active time over 7 days, 30 days, or 12 months on the web dashboard.
            </p>
          </motion.div>
        </div>

        <motion.div initial={{ y: 50, opacity: 0 }} whileInView={{ y: 0, opacity: 1 }} viewport={{ once: true }} transition={{ duration: 1, ease: "easeOut", delay: 0.4 }} className="flex flex-col items-center mt-10">
          <h2 className="text-text-on-dark text-[40px] sm:text-[50px] lg:text-[60px] leading-none tracking-wider mb-8 uppercase text-center" style={{ fontFamily: "'Anton', sans-serif" }}>
            GET IN SHAPE TODAY
          </h2>
          
        </motion.div>
      </div>
      <Footer />
    </div>
  );
}