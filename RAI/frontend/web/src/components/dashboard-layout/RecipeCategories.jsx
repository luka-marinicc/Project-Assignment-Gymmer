import { motion } from "framer-motion";

export default function RecipeCategories({ categories, categoryConfig, myCollectionCount, onOpenCategory }) {
  return (
    <motion.div
      key="categories"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6"
    >
      {categories.map((category) => {
        const config = categoryConfig[category];
        const Icon = config.icon;
        return (
          <button
            key={category}
            onClick={() => onOpenCategory(category)}
            className="flex flex-col items-start p-6 border border-line rounded-2xl hover:border-accent hover:shadow-md transition-all bg-white text-left group"
          >
            <div className={`w-12 h-12 rounded-lg flex items-center justify-center mb-4 ${config.bg} group-hover:scale-110 transition-transform`}>
              <Icon className={`w-6 h-6 ${config.color}`} />
            </div>
            <h3 className="text-lg font-semibold text-text mb-1">
              {config.label}
            </h3>
            <p className="text-sm text-text-muted">
              {category === "my_collection" ? `${myCollectionCount} saved recipes` : 'Explore recipes'}
            </p>
          </button>
        );
      })}
    </motion.div>
  );
}