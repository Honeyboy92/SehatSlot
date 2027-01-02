import { lazy, ReactNode, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, Role, useAuth } from './lib/auth';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import Home from './pages/Home';
const DoctorDetails=lazy(()=>import('./pages/Doctors').then(m=>({default:m.DoctorDetails})));
const FindDoctors=lazy(()=>import('./pages/Doctors').then(m=>({default:m.FindDoctors})));
const HospitalDetails=lazy(()=>import('./pages/Hospitals').then(m=>({default:m.HospitalDetails})));
const Hospitals=lazy(()=>import('./pages/Hospitals').then(m=>({default:m.Hospitals})));
const About=lazy(()=>import('./pages/Info').then(m=>({default:m.About})));
const Contact=lazy(()=>import('./pages/Info').then(m=>({default:m.Contact})));
const NotFound=lazy(()=>import('./pages/Info').then(m=>({default:m.NotFound})));
const Plans=lazy(()=>import('./pages/Info').then(m=>({default:m.Plans})));
const RefundPolicy=lazy(()=>import('./pages/Info').then(m=>({default:m.RefundPolicy})));
const Privacy=lazy(()=>import('./pages/Privacy'));
const Login=lazy(()=>import('./pages/AuthPages').then(m=>({default:m.Login})));
const Register=lazy(()=>import('./pages/AuthPages').then(m=>({default:m.Register})));
const Booking=lazy(()=>import('./pages/Booking').then(m=>({default:m.Booking})));
const Payment=lazy(()=>import('./pages/Booking').then(m=>({default:m.Payment})));
const BookingDetails=lazy(()=>import('./pages/BookingDetails').then(m=>({default:m.BookingDetails})));
const Receipt=lazy(()=>import('./pages/BookingDetails').then(m=>({default:m.Receipt})));
const SecuritySettings=lazy(()=>import('./components/SecurityCenter').then(m=>({default:m.SecuritySettings})));
const QueueBoard = lazy(() => import('./pages/QueueBoard'));
const PatientDashboard = lazy(() => import('./pages/PatientDashboard'));
const DoctorDashboard = lazy(() => import('./pages/DoctorDashboard'));
const AccountantDashboard = lazy(() => import('./pages/AccountantDashboard'));
const ReceptionDashboard = lazy(() => import('./pages/ReceptionDashboard'));
const RefundDashboard = lazy(() => import('./pages/RefundDashboard'));
const HospitalDashboard = lazy(() => import('./pages/HospitalDashboard'));
const FounderDashboard = lazy(() => import('./pages/FounderDashboard'));

function Protected({ role, children }: { role: Role | Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace />;
  if (!([] as Role[]).concat(role).includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  if (window.location.pathname === '/karachi-map') return <BrowserRouter><Suspense fallback={<Spinner />}><Hospitals mapOnly /></Suspense></BrowserRouter>;
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<Spinner />}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="about" element={<About />} />
            <Route path="doctors" element={<FindDoctors />} />
            <Route path="doctors/:id" element={<DoctorDetails />} />
            <Route path="hospitals" element={<Hospitals />} />
            <Route path="hospitals/:id" element={<HospitalDetails />} />
            <Route path="hospitals/:id/queue" element={<QueueBoard />} />
            <Route path="plans" element={<Plans />} />
            <Route path="refund-policy" element={<RefundPolicy />} />
            <Route path="privacy-policy" element={<Privacy />} />
            <Route path="contact" element={<Contact />} />
            <Route path="login" element={<Login />} />
            <Route path="register" element={<Register />} />
            <Route path="book/:doctorId" element={<Booking />} />
            <Route path="payment/:id" element={<Protected role="patient"><Payment /></Protected>} />
            <Route path="booking/:id" element={<Protected role="patient"><BookingDetails /></Protected>} />
            <Route path="booking/:id/receipt" element={<Protected role="patient"><Receipt /></Protected>} />
            <Route path="patient" element={<Protected role="patient"><PatientDashboard /></Protected>} />
            <Route path="doctor" element={<Protected role="doctor"><DoctorDashboard /></Protected>} />
            <Route path="reception" element={<Protected role="receptionist"><ReceptionDashboard /></Protected>} />
            <Route path="refunds" element={<Protected role={['refund_team', 'founder', 'admin']}><RefundDashboard /></Protected>} />
            <Route path="accountant" element={<Protected role="accountant"><AccountantDashboard /></Protected>} />
            <Route path="hospital-admin" element={<Protected role="hospital_admin"><HospitalDashboard /></Protected>} />
            <Route path="account-security" element={<Protected role={['founder','admin','accountant','hospital_admin','receptionist','refund_team','doctor','patient']}><SecuritySettings/></Protected>}/>
            <Route path="founder" element={<Protected role={['founder', 'admin']}><FounderDashboard /></Protected>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
