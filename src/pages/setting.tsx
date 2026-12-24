// src/pages/setting.tsx
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNavbar } from '@hooks/usenavbar';
import { Menu, X } from 'lucide-react';
import SettingAudio from './settingaudio';
import SettingMemory from './settingmemory';
import SettingVisual from './settingvisual';
import SettingUser from './settinguser';

const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { handleLogout } = useNavbar();
  const [isProfileLoading, setIsProfileLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const isSettingsLoading = isProfileLoading;

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    document.addEventListener('click', close);
    window.addEventListener('scroll', close, { passive: true });
    return () => {
      document.removeEventListener('click', close);
      window.removeEventListener('scroll', close);
    };
  }, [menuOpen]);

  return (
    <div className="settings-page-container">
      <main className="content-wrapper" aria-busy={isSettingsLoading}>
        <header className="settings-header">
          <div className="header-left">
            <h1 className="header-title"><span>Control Center</span></h1>
            <p className="header-subtitle"><span>Personalize your experience</span></p>
          </div>
          <div className="settings-menu">
            <button className="settings-menu-btn" type="button" aria-label="Menu" title="WARTHA SENSEI" onClick={(event) => { event.stopPropagation(); setMenuOpen((open) => !open); }}>
              {menuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
            {menuOpen && (
              <div className="settings-menu-list">
                <span>WARTHA SENSEI</span>
                <button type="button" onClick={() => navigate("/")}>Home</button>
                <button type="button" onClick={() => navigate("/dashboard")}>Dashboard</button>
                <button type="button" onClick={() => navigate("/donation")}>Support</button>
                <button type="button" onClick={handleLogout}>Logout</button>
              </div>
            )}
          </div>
        </header>

        {isSettingsLoading && (
          <div className="stack-item settings-page-loading global-card global-card--padded" role="status" aria-label="Loading" aria-live="polite" aria-busy="true">
            <div className="su-loading-container">
              <div className="status-spinner" aria-hidden="true" />
            </div>
          </div>
        )}

        <div className="settings-all-content" hidden={isSettingsLoading} aria-hidden={isSettingsLoading}>
          <SettingUser onLoadingChange={setIsProfileLoading} />
          <SettingVisual />
          <SettingAudio />
          <SettingMemory />
        </div>

        <footer className="settings-footer">
          <div className="footer-status">
            <div className="status-dot"></div>
            <span>WARTHADEV SYSTEM READY</span>
          </div>
        </footer>
      </main>
    </div>
  );
};

export default SettingsPage;
