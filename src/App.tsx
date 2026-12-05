import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AppShell } from './components/layout/AppShell';
import { HomePage } from './pages/HomePage';
import { DailyDispatchPage } from './pages/DailyDispatchPage';
import { DispatchSchedulePage } from './pages/DispatchSchedulePage';
import { OutsourcedReturnsPage } from './pages/OutsourcedReturnsPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { DispatchManagementPage } from './pages/DispatchManagementPage';
import { VehiclesPage } from './pages/VehiclesPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { DriversPage } from './pages/DriversPage';
import { VendorsPage } from './pages/VendorsPage';
import { useFleetStore } from './store/useFleetStore';

export default function App() {
  const initSync = useFleetStore((s) => s.initSync);

  useEffect(() => {
    initSync();
  }, [initSync]);

  return (
    <HashRouter>
      <Toaster
        position="top-center"
        richColors
        toastOptions={{
          duration: 2400,
          className: 'no-print font-sans',
        }}
      />
      <AppShell>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/daily" element={<DailyDispatchPage />} />
          <Route path="/dispatch" element={<DispatchSchedulePage />} />
          <Route
            path="/outsourced-returns"
            element={<OutsourcedReturnsPage />}
          />
          <Route path="/materials" element={<MaterialsPage />} />
          <Route path="/dispatches" element={<DispatchManagementPage />} />
          <Route path="/vehicles" element={<VehiclesPage />} />
          <Route path="/statistics" element={<StatisticsPage />} />
          <Route path="/drivers" element={<DriversPage />} />
          <Route path="/vendors" element={<VendorsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </HashRouter>
  );
}
