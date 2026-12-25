import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';

import DashboardSidebar from '../dashboard-layout/DashboardSidebar';
import HomeScreen from '../dashboard-layout/HomeScreen';
import NutritionMealsPage from '../dashboard-layout/NutritionMealsPage';
import ActivitiesTab from '../dashboard-layout/ActivitiesTab';
import Settings from '../dashboard-layout/Settings';
import RecipesPage from '../dashboard-layout/RecipesPage';
import { API_BASE_URL } from '../../config/api';
import { NETWORK_ERROR, getApiErrorMessage } from '../../lib/apiErrors';

const buildImageUrl = (imageUrl) => {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('http')) return imageUrl;
  return `${API_BASE_URL}${imageUrl}`;
};

export default function DashboardPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('profile');
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const logoutTimerRef = useRef(null);

  const handleLogout = useCallback(() => {
    localStorage.removeItem('access_token');
    navigate('/');
  }, [navigate]);

  const returnToSignIn = useCallback((notice) => {
    localStorage.removeItem('access_token');
    navigate('/profile', { replace: true, state: { notice } });
  }, [navigate]);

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
        navigate('/profile-setup', { replace: true });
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
  }, [navigate, handleSessionExpired]);

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (!token) {
      navigate('/');
      return;
    }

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
  }, [navigate, loadUserData, resetLogoutTimer]); 

  if (loading) {
    return (
      <div className="h-screen w-full bg-[#2b2b2b] flex items-center justify-center text-white font-mono">
        <motion.div 
          animate={{ rotate: 360 }}
          transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
          className="w-8 h-8 border-2 border-white border-t-[#00a97f] rounded-full"
        />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="h-screen w-full bg-[#2b2b2b] flex items-center justify-center p-6 font-sans text-white">
        <div role="alert" className="max-w-md text-center">
          <h1 className="text-xl font-semibold mb-2">We couldn't load your account</h1>
          <p className="text-sm text-[#c5c5c5] mb-6">{loadError} You are still signed in.</p>
          <div className="flex justify-center gap-3">
            <button type="button" onClick={loadUserData} className="px-5 py-2.5 rounded-xl bg-[#00a97f] hover:bg-[#008a68] text-sm font-semibold transition-colors cursor-pointer">Try again</button>
            <button type="button" onClick={handleLogout} className="px-5 py-2.5 rounded-xl border border-[#c5c5c5]/40 hover:bg-white/10 text-sm font-semibold transition-colors cursor-pointer">Log out</button>
          </div>
        </div>
      </div>
    );
  }

  // A redirect is in progress.
  if (!userData) return <div className="h-screen w-full bg-[#2b2b2b]" />;

  return (
    <div className="flex h-screen w-full bg-[#2b2b2b] font-sans overflow-hidden">
      
      {/* SIDEBAR */}
      <DashboardSidebar 
        userData={userData} 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        onLogout={handleLogout} 
      />

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 h-full bg-[#ffffff] overflow-hidden relative flex flex-col">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="w-full h-full flex flex-col overflow-y-auto custom-scrollbar"
          >
            {activeTab === 'profile' && <HomeScreen userData={userData} setUserData={setUserData} setActiveTab={setActiveTab} />}
            {activeTab === 'settings' && <Settings userData={userData} setUserData={setUserData} />}
            {activeTab === 'nutrition' && <NutritionMealsPage onSessionExpired={handleSessionExpired} />}
            {activeTab === 'activities' && <ActivitiesTab />}
            {activeTab === 'meals' && <RecipesPage />}
          </motion.div>
        </AnimatePresence>
      </main>

    </div>
  );
}