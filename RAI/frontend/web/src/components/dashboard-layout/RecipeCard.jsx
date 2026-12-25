import { motion } from "framer-motion";
import { Heart, ChefHat, Flame, CheckCircle2 } from "lucide-react";

export default function RecipeCard({ recipe, liked, onToggleLike, onClick }) {
  return (
    <div
      className="group relative isolate flex flex-col bg-white border border-line rounded-2xl overflow-hidden hover:shadow-lg hover:border-accent/30 transition-all cursor-pointer"
    >
      <div className="relative w-full bg-background flex-shrink-0 flex items-center justify-center" style={{ height: '200px' }}>
        <ChefHat className="w-10 h-10 text-muted absolute" />
        {(recipe.image_url || recipe.image) && (
          <img
            src={recipe.image_url || recipe.image}
            alt=""
            onError={(e) => { e.currentTarget.style.opacity = '0'; }}
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 z-10"
          />
        )}
        
        <motion.button
          type="button"
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => onToggleLike(recipe)}
          aria-label={`Save ${recipe.title} to My Collection`}
          aria-pressed={liked}
          className="absolute top-2 right-2 p-3.5 rounded-full bg-white/95 shadow-sm z-20 group/btn"
        >
          <motion.div
            initial={false}
            animate={{ scale: liked ? [1, 1.3, 1] : 1 }}
            transition={{ duration: 0.4, type: "spring", bounce: 0.5 }}
          >
            <Heart 
              className="w-4 h-4 transition-colors"
              fill={liked ? "var(--color-danger)" : "none"}
              color={liked ? "var(--color-danger)" : "var(--color-text-muted)"}
            />
          </motion.div>
        </motion.button>
      </div>
      
      <div className="p-5 flex flex-col flex-1">
        <h3 className="text-base font-bold text-text mb-4 line-clamp-2 group-hover:text-accent-text transition-colors">
          {/* The ::after layer makes the whole card clickable */}
          <button
            type="button"
            onClick={onClick}
            className="text-left cursor-pointer outline-none after:absolute after:inset-0 after:z-10 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-text"
          >
            {recipe.title}
          </button>
        </h3>
        <div className="mt-auto flex items-center gap-4 text-xs font-semibold flex-wrap">
          <span className="flex items-center gap-1.5 bg-warning-soft text-warning-text px-3 py-1.5 rounded-lg border border-warning/30">
            <Flame className="w-3.5 h-3.5 text-warning-text" />
            {recipe.calories ?? "--"} kcal
          </span>
          <span className="flex items-center gap-1.5 bg-success-soft text-accent-text px-3 py-1.5 rounded-lg border border-accent/20">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {recipe.protein ?? "--"}g Pro
          </span>
        </div>
      </div>
    </div>
  );
}