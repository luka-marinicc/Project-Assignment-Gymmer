import { useState, useEffect, useRef, useCallback } from 'react';
import { Navigate, useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';

import DashboardSidebar from '../dashboard-layout/DashboardSidebar';
import DashboardBottomNav from '../dashboard-layout/DashboardBottomNav';
import { API_BASE_URL } from '../../config/api';
import { NETWORK_ERROR, getApiErrorMessage } from '../../lib/apiErrors';
import { clearToken, getToken } from '../../lib/session';

const buildImageUrl = (imageUrl) => {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('http')) return imageUrl;
  return `${API_BASE_URL}${imageUrl}`;
};

export default function DashboardPage() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // State instead of navigate(), which changes with every route and would reload the account.
  const [redirect, setRedirect] = useState(() => (getToken() ? null : { to: '/' }));
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const logoutTimerRef = useRef(null);

  const handleLogout = useCallback(() => {
    clearToken();
    navigate('/');
  }, [navigate]);

  const returnToSignIn = useCallback((notice) => {
    clearToken();
    setRedirect({ to: '/profile', state: { notice } });
  }, []);

  const handleSessionExpired = useCallback(() => {
    returnToSignIn('Your session has expired. Sign in to continue.');
  }, [returnToSignIn]);

  const resetLogoutTimer = useCallback(() => {
    if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
    logoutTimerRef.current = setTimeout(() => {
      returnToSignIn('You were signed out after 30 minutes of inactivity. Sign in to continue.');
    }, 30 * 60 * 1000);
  }, [returnToSignIn]);

  const loadUserData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const headers = { "Authorization": `Bearer ${localStorage.getItem('access_token')}` };
      const [userRes, profileRes] = await Promise.all([
        fetch(`${API_BASE_URL}/auth/me`, { headers }),
        fetch(`${API_BASE_URL}/users/me/profile`, { headers })
      ]);

      if (userRes.status === 401 || profileRes.status === 401) {
        handleSessionExpired();
        return;
      }

      if (!userRes.ok) {
        setLoadError(await getApiErrorMessage(userRes));
        return;
      }

      const userBaseData = await userRes.json();
      if (profileRes.status === 404 || !userBaseData.profile_completed) {
        setRedirect({ to: '/profile-setup' });
        return;
      }

      if (!profileRes.ok) {
        setLoadError(await getApiErrorMessage(profileRes));
        return;
      }

      setUserData({
        ...userBaseData,
        profileImage: buildImageUrl(userBaseData.profile_image_url),
        profile: await profileRes.json()
      });
    } catch (error) {
      console.error("Failed to load account:", error);
      setLoadError(NETWORK_ERROR);
    } finally {
      setLoading(false);
    }
  }, [handleSessionExpired]);

  useEffect(() => {
    if (!getToken()) return;

    window.addEventListener('mousemove', resetLogoutTimer);
    window.addEventListener('keydown', resetLogoutTimer);
    window.addEventListener('click', resetLogoutTimer);
    resetLogoutTimer();

    loadUserData();

    return () => {
      window.removeEventListener('mousemove', resetLogoutTimer);
      window.removeEventListener('keydown', resetLogoutTimer);
      window.removeEventListener('click', resetLogoutTimer);
      if (logoutTimerRef.current) clearTimeout(logoutTimerRef.current);
    };
  }, [loadUserData, resetLogoutTimer]); 

  const page = useOutlet({ userData, setUserData, onSessionExpired: handleSessionExpired });

  if (redirect) return <Navigate {...redirect} replace />;

  if (loading) {
    return (
      <div role="status" aria-label="Loading your account" className="h-screen w-full bg-sidebar flex items-center justify-center text-white font-mono">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
          className="w-8 h-8 border-2 border-white border-t-accent rounded-full"
        />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="h-screen w-full bg-sidebar flex items-center justify-center p-6 font-sans text-white">
        <div role="alert" className="max-w-md text-center">
          <h1 className="text-xl font-semibold mb-2">We couldn't load your account</h1>
          <p className="text-sm text-muted mb-6">{loadError} You are still signed in.</p>
          <div className="flex justify-center gap-3">
            <button type="button" onClick={loadUserData} className="px-5 py-2.5 rounded-xl bg-accent text-text hover:bg-accent-light text-sm font-semibold transition-colors cursor-pointer">Try again</button>
            <button type="button" onClick={handleLogout} className="px-5 py-2.5 rounded-xl border border-muted/40 hover:bg-white/10 text-sm font-semibold transition-colors cursor-pointer">Log out</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row h-dvh w-full bg-sidebar font-sans overflow-hidden">
      
      {/* SIDEBAR */}
      <DashboardSidebar 
        userData={userData} 
        onLogout={handleLogout} 
      />

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 min-h-0 min-w-0 bg-white overflow-hidden relative flex flex-col">
        <AnimatePresence mode="wait">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="w-full h-full flex flex-col overflow-y-auto custom-scrollbar"
          >
            {page}
          </motion.div>
        </AnimatePresence>
      </main>

      <DashboardBottomNav />

    </div>
  );
}