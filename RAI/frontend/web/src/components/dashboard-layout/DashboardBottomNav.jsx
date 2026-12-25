import { NavLink } from 'react-router-dom';
import { DASHBOARD_NAV, navLinkColors } from './dashboardNav';

export default function DashboardBottomNav() {
  return (
    <nav aria-label="Dashboard" className="lg:hidden flex-shrink-0 bg-sidebar border-t border-sidebar-raised font-mono">
      <ul className="grid grid-cols-5 gap-1 p-1 max-w-2xl mx-auto">
        {DASHBOARD_NAV.map((item) => (
          <li key={item.path}>
            <NavLink
              to={item.path}
              end
              className={(state) => `h-14 flex flex-col items-center justify-center gap-1 rounded-lg ${navLinkColors(state)}`}
            >
              <item.icon className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
              <span className="text-[11px]">{item.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
