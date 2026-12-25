import { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Key, Eye, EyeOff } from 'lucide-react';
import { API_BASE_URL } from '../../config/api';
import FormFeedback from '../ui/FormFeedback';
import { NETWORK_ERROR } from '../../lib/apiErrors';

export default function SettingsSecurity() {
  const [securityFormData, setSecurityFormData] = useState({ 
    currentPassword: '', 
    newPassword: '', 
    confirmPassword: '' 
  });
  
  const [showPassword, setShowPassword] = useState({
    current: false,
    new: false,
    confirm: false
  });

  const [securityError, setSecurityError] = useState(null);
  const [securitySuccess, setSecuritySuccess] = useState(false);
  const [securityLoading, setSecurityLoading] = useState(false);

  const handleSecurityChange = (e) => {
    setSecurityFormData({ ...securityFormData, [e.target.name]: e.target.value });
    setSecuritySuccess(false);
    setSecurityError(null);
  };

  const toggleVisibility = (field) => {
    setShowPassword(prev => ({ ...prev, [field]: !prev[field] }));
  };

  const handleSecuritySubmit = async (e) => {
    e.preventDefault();
    setSecurityError(null);
    setSecuritySuccess(false);

    if (securityFormData.newPassword.length < 8) {
      setSecurityError("New password must be at least 8 characters long.");
      return;
    }
    if (securityFormData.newPassword !== securityFormData.confirmPassword) {
      setSecurityError("Passwords do not match.");
      return;
    }

    setSecurityLoading(true);

    try {
      const response = await fetch(`${API_BASE_URL}/auth/change-password`, {
        method: "PUT", 
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${localStorage.getItem('access_token')}`
        },
        body: JSON.stringify({
          current_password: securityFormData.currentPassword,
          new_password: securityFormData.newPassword
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        setSecurityError(data.detail || "Failed to update password.");
        setSecurityLoading(false);
        return;
      }

      setSecuritySuccess(true);
      setSecurityFormData({ currentPassword: '', newPassword: '', confirmPassword: '' }); 
      setTimeout(() => setSecuritySuccess(false), 3000);
    } catch {
      setSecurityError(NETWORK_ERROR);
    } finally {
      setSecurityLoading(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-5 sm:p-8 md:p-10">
      <form onSubmit={handleSecuritySubmit}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
          <div>
            <h2 className="text-xl font-bold text-text">Security</h2>
            <p className="text-sm text-text-muted mt-1">Manage your password.</p>
          </div>
          <div className="flex gap-3">
            <button 
              type="submit" 
              disabled={securityLoading} 
              className={`px-5 py-2.5 text-sm font-semibold text-text bg-accent rounded-xl hover:bg-accent-light transition-colors ${securityLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {securityLoading ? 'Updating...' : 'Update Security'}
            </button>
          </div>
        </div>

        <FormFeedback error={securityError} success={securitySuccess && "Password updated successfully!"} />

        <div className="divide-y divide-line">
          {/* Change Password */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 py-8">
            <div>
              <div className="text-sm font-semibold text-text">Change Password</div>
              <div className="text-xs text-text-muted mt-1">Ensure your account stays secure.</div>
            </div>
            <div className="lg:col-span-2 space-y-4 max-w-2xl">
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
                <input 
                  type={showPassword.current ? "text" : "password"} 
                  name="currentPassword"
                  value={securityFormData.currentPassword}
                  onChange={handleSecurityChange}
                  placeholder="Old Password"
                  aria-label="Old Password"
                  required
                  className="w-full bg-white border border-control rounded-xl pl-11 pr-12 py-2.5 text-sm text-text focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all" 
                />
                <button 
                  type="button" 
                  onClick={() => toggleVisibility('current')}
                  aria-label={showPassword.current ? 'Hide old password' : 'Show old password'}
                  className="absolute right-0 inset-y-0 w-11 flex items-center justify-center rounded-xl text-text-muted hover:text-text cursor-pointer"
                >
                  {showPassword.current ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              
              <div className="relative">
                <Key className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
                <input 
                  type={showPassword.new ? "text" : "password"} 
                  name="newPassword"
                  value={securityFormData.newPassword}
                  onChange={handleSecurityChange}
                  placeholder="New Password"
                  aria-label="New Password"
                  required
                  className="w-full bg-white border border-control rounded-xl pl-11 pr-12 py-2.5 text-sm text-text focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all" 
                />
                <button 
                  type="button" 
                  onClick={() => toggleVisibility('new')}
                  aria-label={showPassword.new ? 'Hide new password' : 'Show new password'}
                  className="absolute right-0 inset-y-0 w-11 flex items-center justify-center rounded-xl text-text-muted hover:text-text cursor-pointer"
                >
                  {showPassword.new ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              
              <div className="relative">
                <Key className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
                <input 
                  type={showPassword.confirm ? "text" : "password"} 
                  name="confirmPassword"
                  value={securityFormData.confirmPassword}
                  onChange={handleSecurityChange}
                  placeholder="Confirm New Password"
                  aria-label="Confirm New Password"
                  required
                  className="w-full bg-white border border-control rounded-xl pl-11 pr-12 py-2.5 text-sm text-text focus:border-accent focus:ring-1 focus:ring-accent outline-none transition-all" 
                />
                <button 
                  type="button" 
                  onClick={() => toggleVisibility('confirm')}
                  aria-label={showPassword.confirm ? 'Hide password confirmation' : 'Show password confirmation'}
                  className="absolute right-0 inset-y-0 w-11 flex items-center justify-center rounded-xl text-text-muted hover:text-text cursor-pointer"
                >
                  {showPassword.confirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

        </div>
      </form>
    </motion.div>
  );
}