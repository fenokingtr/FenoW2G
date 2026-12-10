import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { I18nProvider } from './i18n/I18nContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { loadProfile, saveProfile, type LocalProfile } from './lib/identity';
import { Navbar } from './components/Navbar';
import { HomePage } from './pages/HomePage';
import { RoomPage } from './pages/RoomPage';
import { AboutPage } from './pages/AboutPage';

function AppShell() {
  const [profile, setProfile] = useState<LocalProfile>(() => loadProfile());
  const location = useLocation();
  const isRoom = location.pathname.startsWith('/room/');

  const handleUpdateProfile = (next: LocalProfile) => {
    saveProfile(next);
    setProfile(next);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-base)] text-[var(--ink-primary)]">
      <Navbar profile={profile} onUpdateProfile={handleUpdateProfile} compact={isRoom} />
      <div className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage profile={profile} onUpdateProfile={handleUpdateProfile} />} />
          <Route path="/room/:id" element={<RoomPage profile={profile} />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <ToastProvider>
          <BrowserRouter>
            <AppShell />
          </BrowserRouter>
        </ToastProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
