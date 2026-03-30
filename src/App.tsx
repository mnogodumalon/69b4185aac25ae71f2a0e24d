import { lazy, Suspense } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { ActionsProvider } from '@/context/ActionsContext';
import { Layout } from '@/components/Layout';
import DashboardOverview from '@/pages/DashboardOverview';
import AdminPage from '@/pages/AdminPage';
import KategorienPage from '@/pages/KategorienPage';
import PersonenPage from '@/pages/PersonenPage';

const KategoriezuweisungPage = lazy(() => import('@/pages/intents/KategoriezuweisungPage'));
const TerminplanungPage = lazy(() => import('@/pages/intents/TerminplanungPage'));

export default function App() {
  return (
    <HashRouter>
      <ActionsProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<DashboardOverview />} />
            <Route path="kategorien" element={<KategorienPage />} />
            <Route path="personen" element={<PersonenPage />} />
            <Route path="admin" element={<AdminPage />} />
            <Route path="intents/kategoriezuweisung" element={<Suspense><KategoriezuweisungPage /></Suspense>} />
            <Route path="intents/terminplanung" element={<Suspense><TerminplanungPage /></Suspense>} />
          </Route>
        </Routes>
      </ActionsProvider>
    </HashRouter>
  );
}
