import { useCallback, useEffect, useState } from 'react';
import { apiClient } from './api/client';
import { ComplaintModal } from './components/ComplaintModal';
import { Navbar } from './components/Navbar';
import { AdminDashboard } from './pages/AdminDashboard';
import { AnalyticsDashboard } from './pages/AnalyticsDashboard';
import { CitizenPortal } from './pages/CitizenPortal';
import { LandingPage } from './pages/LandingPage';
import { LoginModal } from './pages/LoginModal';
import type {
  AnalyticsOverview,
  AppView,
  Complaint,
  Department,
  HealthStatus,
} from './types';

export function App() {
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(
    null
  );
  const [loginOpen, setLoginOpen] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);

  const refreshData = useCallback(async () => {
    const [complaintsRes, analyticsRes, deptsRes, healthRes] =
      await Promise.allSettled([
        apiClient.getComplaints({ sort_by: 'priority' }),
        apiClient.getAnalyticsOverview(),
        apiClient.getDepartments(),
        apiClient.getHealth(),
      ]);

    if (complaintsRes.status === 'fulfilled') {
      setComplaints(complaintsRes.value);
    }
    if (analyticsRes.status === 'fulfilled') {
      setAnalytics(analyticsRes.value);
    }
    if (deptsRes.status === 'fulfilled') {
      setDepartments(deptsRes.value);
    }
    if (healthRes.status === 'fulfilled') {
      setHealth(healthRes.value);
    }
  }, []);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    try {
      await apiClient.seedDemoData();
      await refreshData();
    } catch {
      // Ignore if backend unavailable
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleComplaintUpdated = (updated: Complaint) => {
    setComplaints((prev) =>
      prev.map((c) => (c.id === updated.id ? updated : c))
    );
    setSelectedComplaint(updated);
    void apiClient
      .getAnalyticsOverview()
      .then(setAnalytics)
      .catch(() => {});
  };

  const hasDemoData = complaints.some((c) => c.is_demo);

  return (
    <div className="command-grid-bg min-h-screen flex flex-col text-slate-100">
      <Navbar
        activeView={activeView}
        onNavigate={setActiveView}
        onOpenLogin={() => setLoginOpen(true)}
        hasDemoData={hasDemoData}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {activeView === 'overview' && (
          <LandingPage
            complaints={complaints}
            analytics={analytics}
            health={health}
            onNavigate={setActiveView}
            onSelectComplaint={setSelectedComplaint}
            onSeedDemo={handleSeedDemo}
            seedingDemo={seedingDemo}
          />
        )}

        {activeView === 'citizen' && (
          <CitizenPortal
            complaints={complaints}
            onRefreshComplaints={refreshData}
            onSelectComplaint={setSelectedComplaint}
            onOpenLogin={() => setLoginOpen(true)}
          />
        )}

        {activeView === 'admin' && (
          <AdminDashboard
            complaints={complaints}
            heatmapPoints={analytics?.heatmap_points || []}
            onSelectComplaint={setSelectedComplaint}
            onOpenLogin={() => setLoginOpen(true)}
          />
        )}

        {activeView === 'analytics' && (
          <AnalyticsDashboard
            analytics={analytics}
            complaints={complaints}
            onSelectComplaint={setSelectedComplaint}
          />
        )}
      </main>

      <footer className="border-t border-slate-800/80 bg-[#060a13]/80 py-4 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
          <span className="font-mono">
            CivicEye Smart-City Command Platform
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            YOLO + OpenCV Vision · Spatial Duplicate Guard · Real-Time Dispatch
          </span>
        </div>
      </footer>

      <ComplaintModal
        complaint={selectedComplaint}
        departments={departments}
        onClose={() => setSelectedComplaint(null)}
        onUpdated={handleComplaintUpdated}
      />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={() => {
          void refreshData();
        }}
      />
    </div>
  );
}

export default App;
