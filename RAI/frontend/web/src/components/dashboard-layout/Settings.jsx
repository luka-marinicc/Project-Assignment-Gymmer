import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { motion } from 'framer-motion';

import SettingsDetails from './SettingsDetails';
import SettingsProfile from './SettingsProfile';
import SettingsSecurity from './SettingsSecurity';

export default function Settings() {
  const { userData, setUserData } = useOutletContext();
  const [activeTab, setActiveTab] = useState('details');

  const tabs = [
    { id: 'details', label: 'My details' },
    { id: 'profile', label: 'Profile' },
    { id: 'security', label: 'Security' }
  ];

  return (
    <div className="w-full max-w-5xl mx-auto p-4 sm:p-8 md:p-10 lg:p-12">
      {/* Header & Title */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-text mb-6">Settings</h1>
        
        {/* Navigation Tabs */}
        <div className="flex items-center gap-8 border-b border-line">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={activeTab === tab.id}
              className={`pb-4 text-sm font-semibold transition-colors relative ${
                activeTab === tab.id 
                  ? 'text-text' 
                  : 'text-text-muted hover:text-text'
              }`}
            >
              {tab.label}
              {activeTab === tab.id && (
                <motion.div 
                  layoutId="activeTab" 
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-accent" 
                />
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-line shadow-sm overflow-hidden">
        {activeTab === 'details' && <SettingsDetails userData={userData} setUserData={setUserData} />}
        {activeTab === 'profile' && <SettingsProfile userData={userData} setUserData={setUserData} />}
        {activeTab === 'security' && <SettingsSecurity />}
      </div>
    </div>
  );
}