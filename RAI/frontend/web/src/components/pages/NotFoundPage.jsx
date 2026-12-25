import { Link } from "react-router-dom";
import Navigation from "../ui/Navigation";
import { useToken } from "../../lib/session";

export default function NotFoundPage() {
  const isLoggedIn = !!useToken();

  return (
    <div className="min-h-screen w-full bg-sidebar flex items-center justify-center p-6 font-sans text-white">
      <Navigation />
      <main className="max-w-md text-center">
        <h1 className="text-3xl font-semibold mb-3">Page not found</h1>
        <p className="text-muted mb-8">There is no page at this address. Check the link for typos, or continue from here.</p>
        <div className="flex flex-wrap justify-center gap-3">
          {isLoggedIn && (
            <Link to="/dashboard" className="px-5 py-2.5 rounded-xl bg-accent text-text hover:bg-accent-light text-sm font-semibold transition-colors">Go to Dashboard</Link>
          )}
          <Link to="/" className="px-5 py-2.5 rounded-xl border border-muted/40 hover:bg-white/10 text-sm font-semibold transition-colors">Go to home page</Link>
        </div>
      </main>
    </div>
  );
}
