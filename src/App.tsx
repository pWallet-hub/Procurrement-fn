import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth, RequireRole } from './auth/guards';
import { AppShell } from './components/layout/AppShell';
import { Login } from './pages/auth/Login';
import { SsoComplete } from './pages/auth/SsoComplete';
import { AcceptInvite } from './pages/auth/AcceptInvite';
import { ExternalSign } from './pages/public/ExternalSign';
import { Verify } from './pages/public/Verify';
import { Dashboard } from './pages/Dashboard';
import { CasesList } from './pages/cases/CasesList';
import { NewCase } from './pages/cases/NewCase';
import { CaseDetail } from './pages/cases/CaseDetail';
import { DocumentPage } from './pages/documents/DocumentPage';
import { StandaloneList } from './pages/documents/StandaloneList';
import { StandaloneNew } from './pages/documents/StandaloneNew';
import { Archive } from './pages/documents/Archive';
import { Notifications } from './pages/account/Notifications';
import { Audit } from './pages/reports/Audit';
import { Reports } from './pages/reports/Reports';
import { Profile } from './pages/account/Profile';
import { NotFound } from './pages/NotFound';
import { AdminLayout } from './pages/admin/AdminLayout';
import { UsersAdmin } from './pages/admin/UsersAdmin';
import { DepartmentsAdmin, BudgetLinesAdmin, SuppliersAdmin, ProgramsAdmin, TravellersAdmin } from './pages/admin/LookupAdmin';
import { TemplatesAdmin } from './pages/admin/TemplatesAdmin';
import { AdminOverview } from './pages/admin/AdminOverview';
import { SystemHealth } from './pages/admin/SystemHealth';
import { Help } from './pages/Help';
import { AUDIT_ROLES, REPORT_ROLES } from './auth/permissions';

export function App() {
  return (
    <Routes>
      {/* public */}
      <Route path="/login" element={<Login />} />
      <Route path="/sso/complete" element={<SsoComplete />} />
      <Route path="/accept-invite" element={<AcceptInvite />} />
      <Route path="/sign/:token" element={<ExternalSign />} />
      <Route path="/verify/:documentId" element={<Verify />} />

      {/* signed in */}
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<Dashboard />} />
          <Route path="cases" element={<CasesList />} />
          <Route path="cases/new" element={<NewCase />} />
          <Route path="cases/:id" element={<CaseDetail />} />
          <Route path="documents/:id" element={<DocumentPage />} />
          <Route path="requests" element={<StandaloneList docType="GR-06" title="Requests" noun="request" basePath="/requests" />} />
          <Route path="requests/new" element={<StandaloneNew docType="GR-06" title="New request (GR-06)" basePath="/requests" listLabel="requests" />} />
          <Route path="expenses" element={<StandaloneList docType="SE-11" title="Staff expense claims" noun="claim" basePath="/expenses" />} />
          <Route path="expenses/new" element={<StandaloneNew docType="SE-11" title="New staff expense claim (SE-11)" basePath="/expenses" listLabel="expense claims" />} />
          <Route path="memos" element={<StandaloneList docType="IM-08" title="Memos" noun="memo" basePath="/memos" />} />
          <Route path="memos/new" element={<StandaloneNew docType="IM-08" title="New memo (IM-08)" basePath="/memos" listLabel="memos" />} />
          <Route path="travel" element={<StandaloneList docType="TC-10" title="Travel clearances" noun="travel clearance" basePath="/travel" />} />
          <Route path="travel/new" element={<StandaloneNew docType="TC-10" title="New travel clearance (TC-10)" basePath="/travel" listLabel="travel clearances" />} />
          <Route path="archive" element={<Archive />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="profile" element={<Profile />} />
          <Route path="help" element={<Help />} />
          <Route path="audit" element={<RequireRole roles={AUDIT_ROLES}><Audit /></RequireRole>} />
          <Route path="reports" element={<RequireRole roles={REPORT_ROLES}><Reports /></RequireRole>} />
          <Route path="admin" element={<RequireRole roles={['admin']}><AdminLayout /></RequireRole>}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<AdminOverview />} />
            <Route path="system" element={<SystemHealth />} />
            <Route path="users" element={<UsersAdmin />} />
            <Route path="departments" element={<DepartmentsAdmin />} />
            <Route path="budget-lines" element={<BudgetLinesAdmin />} />
            <Route path="suppliers" element={<SuppliersAdmin />} />
            <Route path="programs" element={<ProgramsAdmin />} />
            <Route path="travellers" element={<TravellersAdmin />} />
            <Route path="templates" element={<TemplatesAdmin />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
