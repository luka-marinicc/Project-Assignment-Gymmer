import { LayoutDashboard, Apple, ChefHat, Dumbbell, Settings } from 'lucide-react';

export const DASHBOARD_NAV = [
  { path: '/dashboard', icon: LayoutDashboard, label: 'Home' },
  { path: '/dashboard/nutrition', icon: Apple, label: 'Nutrition' },
  { path: '/dashboard/activity', icon: Dumbbell, label: 'Activity' },
  { path: '/dashboard/recipes', icon: ChefHat, label: 'Recipes' },
  { path: '/dashboard/settings', icon: Settings, label: 'Settings' },
];

export const navLinkColors = ({ isActive }) =>
  `transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white ${
    isActive ? 'bg-sidebar-raised text-white shadow-sm' : 'text-text-on-dark hover:bg-sidebar-raised/60'
  }`;
