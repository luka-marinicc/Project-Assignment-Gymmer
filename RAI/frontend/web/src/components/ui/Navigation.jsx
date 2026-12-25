import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Menu, X, Home, Activity, Flame, Utensils, User, UserPlus, Shield, FileText, LogOut } from "lucide-react";
import { API_BASE_URL } from "../../config/api";
import Dialog from "./Dialog";
import { clearToken, getToken, useToken } from "../../lib/session";

export default function Navigation() {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const token = useToken();

  // Only a 401 ends the session; network and server failures keep the user signed in.
  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE_URL}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => {
        // The user may have signed in again while this request was pending.
        if (response.status === 401 && getToken() === token) clearToken();
      })
      .catch((error) => console.error("Session check failed:", error));
  }, [token]);

  const handleLogout = () => {
    setIsDrawerOpen(false);
    clearToken();
    navigate("/");
  };

  const navLinks = [
    ...(token ? [{ path: "/dashboard", label: "Dashboard", icon: <Home size={20} /> }] : []),
    { path: "/workout", label: "Workouts", icon: <Activity size={20} /> },
    { path: "/running", label: "Running", icon: <Flame size={20} /> },
    { path: "/food", label: "Nutrition", icon: <Utensils size={20} /> },
    ...(token ? [] : [{ path: "/register", label: "Register", icon: <UserPlus size={20} /> }]),
    { path: "/privacy-policy", label: "Privacy Policy", icon: <Shield size={20} /> },
    { path: "/tos", label: "Terms of Service", icon: <FileText size={20} /> },
  ];

  return (
    <>
      {/* Fixed Navbar for all pages; only the button takes clicks */}
      <header className="fixed top-0 left-0 w-full flex items-center justify-between px-6 py-6 z-50 pointer-events-none">
        <button
          onClick={() => setIsDrawerOpen(true)}
          className="pointer-events-auto text-text-on-dark hover:text-accent transition-colors p-2 cursor-pointer flex items-center justify-center bg-sidebar/50 rounded-lg backdrop-blur-sm"
          aria-label="Open Menu"
        >
          <Menu size={36} strokeWidth={2.5} />
        </button>
      </header>

      {/* Drawer Menu */}
      <AnimatePresence>
        {isDrawerOpen && (
          <Dialog label="Menu" onClose={() => setIsDrawerOpen(false)}>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDrawerOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] cursor-pointer"
            />

            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed top-0 left-0 h-full w-80 bg-sidebar text-text-on-dark shadow-2xl z-[70] flex flex-col"
            >
              <div className="p-6 flex items-center justify-between border-b border-sidebar">
                <div className="flex items-center gap-3">
                  <span className="text-2xl font-black tracking-widest text-accent">
                    GYMMER
                  </span>
                </div>
                <button
                  onClick={() => setIsDrawerOpen(false)}
                  aria-label="Close menu"
                  className="text-muted hover:text-white transition-colors p-2 -m-1 cursor-pointer"
                >
                  <X size={28} />
                </button>
              </div>

              <nav className="flex-1 overflow-y-auto py-6 px-4 flex flex-col gap-2 scrollbar-hide">
                {navLinks.map((link) => {
                  const isActive = location.pathname === link.path;
                  return (
                    <Link
                      key={link.path}
                      to={link.path}
                      onClick={() => setIsDrawerOpen(false)}
                      className={`flex items-center gap-4 px-4 py-3 rounded-xl transition-colors text-lg font-medium group ${
                        isActive 
                          ? "bg-accent text-text shadow-md" 
                          : "hover:bg-sidebar-raised text-text-on-dark"
                      }`}
                    >
                      <span className={`${isActive ? "text-text" : "text-accent group-hover:text-white"} transition-colors`}>
                        {link.icon}
                      </span>
                      {link.label}
                    </Link>
                  );
                })}
              </nav>

              <div className="p-6 border-t border-sidebar">
                {token ? (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center justify-center gap-3 bg-sidebar hover:bg-accent text-white hover:text-text py-4 rounded-xl transition-colors font-bold text-lg cursor-pointer"
                  >
                    <LogOut size={22} />
                    Log out
                  </button>
                ) : (
                  <Link
                    to="/profile"
                    onClick={() => setIsDrawerOpen(false)}
                    className="w-full flex items-center justify-center gap-3 bg-sidebar hover:bg-accent text-white hover:text-text py-4 rounded-xl transition-colors font-bold text-lg cursor-pointer"
                  >
                    <User size={22} />
                    Login
                  </Link>
                )}
              </div>
            </motion.div>
          </Dialog>
        )}
      </AnimatePresence>
    </>
  );
}