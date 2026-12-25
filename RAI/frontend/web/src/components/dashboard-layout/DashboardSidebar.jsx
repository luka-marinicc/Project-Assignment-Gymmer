import { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { X, ChevronsUpDown, User, LogOut, Radio } from 'lucide-react';
import Dialog from '../ui/Dialog';
import { API_BASE_URL } from '../../config/api';
import { DASHBOARD_NAV, navLinkColors } from './dashboardNav';

export default function DashboardSidebar({ userData, onLogout }) {
  const navigate = useNavigate();
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  
  // States for live device tracking
  const [activeDevices, setActiveDevices] = useState(0);
  const [isDevicesModalOpen, setIsDevicesModalOpen] = useState(false);

  const profileBanner =
    userData?.profile_theme?.banner_gradient ||
    userData?.profileTheme?.banner_gradient ||
    'linear-gradient(135deg, var(--color-sidebar-raised), var(--color-sidebar))';

  // Fetch active devices count from API
  useEffect(() => {
    let isMounted = true;

    const fetchActiveCount = async () => {
      try {
        const token = localStorage.getItem('access_token');
        if (!token) return;

        const res = await fetch(`${API_BASE_URL}/api/users/me/devices/active-count`, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'ngrok-skip-browser-warning': 'true', 
            'Accept': 'application/json', 
          },
        });

        if (res.ok) {
          const data = await res.json();
          if (isMounted) setActiveDevices(data.count ?? 0);
        }
      } catch (error) {
        console.log('Error fetching active devices:', error);
      }
    };

    fetchActiveCount();
    const interval = setInterval(fetchActiveCount, 15000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  const focusRing = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white';

  const accountProps = {
    'data-account': true,
    onBlur: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setIsProfileMenuOpen(false);
    },
    onKeyDown: (e) => {
      if (e.key !== 'Escape' || !isProfileMenuOpen) return;
      setIsProfileMenuOpen(false);
      e.currentTarget.querySelector('[aria-expanded]').focus();
    },
  };

  const triggerProps = {
    type: 'button',
    'aria-label': 'Account menu',
    'aria-expanded': isProfileMenuOpen,
    onClick: () => setIsProfileMenuOpen(!isProfileMenuOpen),
  };

  const accountMenu = isProfileMenuOpen && (
    <div className="bg-sidebar-deep border border-sidebar-raised rounded-lg shadow-xl overflow-hidden py-1 flex flex-col">
      <button
        type="button"
        onClick={(e) => {
          // The menu closes, so the dialog must return focus to its trigger.
          e.currentTarget.closest('[data-account]').querySelector('[aria-expanded]').focus();
          setIsProfileMenuOpen(false);
          setIsDevicesModalOpen(true);
        }}
        className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-muted hover:text-white hover:bg-sidebar-raised/50 transition-colors w-full text-left border-b border-sidebar-raised/50 ${focusRing}`}
      >
        <Radio size={16} className={activeDevices > 0 ? "text-accent-light" : "text-muted"} />
        <span>Live Devices</span>
        {activeDevices > 0 && (
          <span className="ml-auto relative flex h-2 w-2 mr-1">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent-light opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-accent-light"></span>
          </span>
        )}
      </button>
      <button type="button" onClick={onLogout} className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-danger-on-dark hover:bg-danger-on-dark/10 transition-colors w-full text-left ${focusRing}`}>
        <LogOut className="w-4 h-4" /> Log out
      </button>
    </div>
  );

  const avatar = (
    <span className="relative flex-shrink-0">
      {userData?.profileImage ? (
        <img src={userData.profileImage} alt="" className="w-9 h-9 rounded-full object-cover" />
      ) : (
        <span className="w-9 h-9 rounded-full bg-sidebar-raised flex items-center justify-center border border-line-dark"><User className="w-4 h-4 text-muted" /></span>
      )}
      <span className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border border-sidebar ${activeDevices > 0 ? 'bg-accent-light' : 'bg-muted'}`}></span>
    </span>
  );

  const homeButton = (
    <button
      type="button"
      onClick={() => navigate("/")}
      title="Back to home"
      className={`flex items-center gap-3 p-2 rounded-lg transition-opacity cursor-pointer hover:opacity-80 ${focusRing}`}
    >
      <img src="/images/gymmerLogo.svg" alt="" className="w-8 h-8 object-contain flex-shrink-0" />
      <span className="font-semibold text-lg text-white">GYMMER</span>
    </button>
  );

  const [settingsItem] = DASHBOARD_NAV.slice(-1);
  const renderLink = (item) => (
    <NavLink
      key={item.path}
      to={item.path}
      end
      className={(state) => `flex items-center gap-3 px-3 py-2.5 rounded-lg ${navLinkColors(state)}`}
    >
      <item.icon className="w-5 h-5 flex-shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span className="text-sm whitespace-nowrap">{item.label}</span>
    </NavLink>
  );

  return (
    <>
      {/* Mobile and tablet; page links are in DashboardBottomNav */}
      <header className="lg:hidden flex-shrink-0 flex items-center justify-between px-2 py-1 bg-sidebar border-b border-sidebar-raised font-mono">
        {homeButton}
        <div {...accountProps} className="relative">
          <button {...triggerProps} className={`flex p-1.5 rounded-full cursor-pointer ${focusRing}`}>
            {avatar}
          </button>
          <div className="absolute top-full right-0 w-56 z-50">{accountMenu}</div>
        </div>
      </header>

      <aside className="hidden lg:flex h-full w-60 px-4 bg-sidebar flex-col font-mono border-r border-sidebar-raised flex-shrink-0">
        <div className="pt-4 pb-3">{homeButton}</div>

        <nav aria-label="Dashboard" className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1.5">
          {DASHBOARD_NAV.slice(0, -1).map(renderLink)}
          <div className="mt-auto">{renderLink(settingsItem)}</div>
        </nav>

        <div {...accountProps} className="relative mt-4 pt-3 pb-4 border-t border-sidebar-raised/50">
          <div className="absolute bottom-full left-0 w-full z-50">{accountMenu}</div>
          <button
            {...triggerProps}
            className={`relative w-full overflow-hidden flex items-center justify-between p-2 rounded-xl cursor-pointer shadow-sm text-left group ${focusRing}`}
            style={{ background: profileBanner }}
          >
            <span className="absolute inset-0 bg-black/25 group-hover:bg-black/15 transition-colors" />
            <span className="relative flex items-center gap-3 min-w-0">
              {avatar}
              <span className="flex flex-col min-w-0">
                <span className="text-sm font-bold text-white truncate">{userData?.username || "Guest"}</span>
                <span className="text-xs text-white/75 truncate mt-0.5">{userData?.email || "guest@gymmer.com"}</span>
              </span>
            </span>
            <ChevronsUpDown className="relative w-4 h-4 flex-shrink-0 text-white/80 group-hover:text-white" />
          </button>
        </div>
      </aside>

      {isDevicesModalOpen && (
        <Dialog label="Live Devices" onClose={() => setIsDevicesModalOpen(false)}>
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm">
            <div className="relative w-80 rounded-3xl bg-sidebar-deep p-8 shadow-2xl border border-sidebar-raised text-center animate-in fade-in zoom-in duration-200">
              <button onClick={() => setIsDevicesModalOpen(false)} aria-label="Close" className="absolute right-2 top-2 p-3 text-muted hover:text-white transition-colors cursor-pointer"><X size={20} /></button>
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-sidebar border border-sidebar-raised"><Radio size={28} className={activeDevices > 0 ? "text-accent-light" : "text-muted"} /></div>
              <h3 className="mb-2 text-xl font-bold text-white font-sans">Live Devices</h3>
              <p className="mb-6 text-xs text-muted font-sans">System is monitoring your active devices in real-time via MQTT heartbeat.</p>
              <div className="rounded-2xl border border-sidebar-raised bg-sidebar p-5">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-muted font-sans">Currently Active</span>
                <div className={`mt-1 text-5xl font-black font-sans ${activeDevices > 0 ? 'text-accent-light' : 'text-muted'}`}>{activeDevices}</div>
              </div>
              <button onClick={() => setIsDevicesModalOpen(false)} className="mt-6 w-full rounded-xl bg-accent py-3 text-sm font-semibold text-text hover:bg-accent-light transition-colors cursor-pointer font-sans shadow-sm">Got it</button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}