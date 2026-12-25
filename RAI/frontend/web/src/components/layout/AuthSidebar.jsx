import { Camera, Activity, ChefHat, Route } from "lucide-react";

export default function AuthSidebar() {
  return (
    <div className="hidden lg:flex flex-col justify-center w-1/2 p-12 lg:px-24 xl:px-32 2xl:px-48 bg-sidebar">
      <div className="flex items-center gap-2 mb-12">
        <img 
          src="/images/gymmerLogo.svg" 
          alt="Gymmer Logo" 
          className="h-12 w-12 object-contain" 
        />
        <span className="text-xl font-semibold text-text-on-dark">Gymmer</span>
      </div>

      <div className="space-y-10">
        <div className="flex gap-4">
          <Camera className="text-accent h-6 w-6 shrink-0 mt-1" />
          <div>
            <h3 className="text-text-on-dark font-medium mb-1">Snap & Track Nutrition</h3>
            <p className="text-sm text-muted leading-relaxed">Take a photo of your meal in the mobile app to get food suggestions. Choose a match and enter the amount to log its calories and macros.</p>
          </div>
        </div>
        <div className="flex gap-4">
          <Activity className="text-accent h-6 w-6 shrink-0 mt-1" />
          <div>
            <h3 className="text-text-on-dark font-medium mb-1">Activity Sync</h3>
            <p className="text-sm text-muted leading-relaxed">Steps, distance, and active time recorded on your phone appear on your web dashboard.</p>
          </div>
        </div>
        <div className="flex gap-4">
          <ChefHat className="text-accent h-6 w-6 shrink-0 mt-1" />
          <div>
            <h3 className="text-text-on-dark font-medium mb-1">Recipe Inspiration</h3>
            <p className="text-sm text-muted leading-relaxed">Browse high protein and featured recipes with calories and protein, and save the ones you like.</p>
          </div>
        </div>
        <div className="flex gap-4">
          <Route className="text-accent h-6 w-6 shrink-0 mt-1" />
          <div>
            <h3 className="text-text-on-dark font-medium mb-1">Map Your Runs</h3>
            <p className="text-sm text-muted leading-relaxed">Follow your outdoor route on a map and see your distance and average pace in the mobile app.</p>
          </div>
        </div>
      </div>
    </div>
  );
}