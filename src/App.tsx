import { useEffect, useState } from 'react';
import { SpiritGoProvider, useSpiritGo } from './context/SpiritGoContext';
import { ToastContainer } from './components/common/BrandMark';
import { LoginPage } from './components/auth/LoginPage';
import { MemberShell } from './components/member/MemberShell';
import { AdminShell } from './components/admin/AdminShell';
import { AndroidMockupView } from './components/android/AndroidMockupView';

type AppRouteState = {
  view: 'auto' | 'member' | 'admin' | 'android-mockup';
  orderCode: string | null;
};

function parseHash(): AppRouteState {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash.startsWith('/android-mockup')) {
    return { view: 'android-mockup', orderCode: null };
  }
  const adminOrderMatch = hash.match(/^\/admin\/orders\/([A-Za-z0-9-]+)/);
  if (adminOrderMatch) {
    return { view: 'admin', orderCode: adminOrderMatch[1] };
  }
  if (hash.startsWith('/admin')) {
    return { view: 'admin', orderCode: null };
  }
  return { view: 'auto', orderCode: null };
}

function SpiritGoRouter() {
  const { user, initializing, toasts, dismissToast } = useSpiritGo();
  const [route, setRoute] = useState<AppRouteState>(() => parseHash());

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function openAndroidMockup() {
    window.location.hash = '#/android-mockup';
    setRoute({ view: 'android-mockup', orderCode: null });
  }

  function backToMain() {
    window.location.hash = '#/';
    setRoute({ view: 'auto', orderCode: null });
  }

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper-white text-graphite">
        <div className="rounded-spirit bg-fog px-6 py-4 text-sm font-bold">
          Memuat SpiritGo...
        </div>
      </div>
    );
  }

  return (
    <>
      {route.view === 'android-mockup' ? (
        <AndroidMockupView onBackToWebapp={backToMain} />
      ) : !user ? (
        <LoginPage onOpenAndroidMockup={openAndroidMockup} />
      ) : user.role === 'admin' && route.view !== 'member' ? (
        <AdminShell
          initialOrderCode={route.orderCode}
          onSwitchToMember={() => setRoute({ view: 'member', orderCode: null })}
          onOpenAndroidMockup={openAndroidMockup}
        />
      ) : (
        <MemberShell
          onSwitchToAdmin={
            user.role === 'admin'
              ? () => setRoute({ view: 'admin', orderCode: null })
              : undefined
          }
          onOpenAndroidMockup={openAndroidMockup}
        />
      )}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export function App() {
  return (
    <SpiritGoProvider>
      <SpiritGoRouter />
    </SpiritGoProvider>
  );
}

export default App;
