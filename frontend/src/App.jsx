import { useEffect, useLayoutEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import Navbar from "./components/Navbar";
import ProtectedRoute from "./components/ProtectedRoute";
import Home from "./pages/Home";
import Demo from "./pages/Demo";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Profile from "./pages/Profile";
import UploadCV from "./pages/UploadCV";
import Interview from "./pages/Interview";
import Report from "./pages/Report";
import { authService } from "./services/authService";
import { Toaster } from 'react-hot-toast';
import { wakeInterviewApi, walkthroughFixture } from './services/api';

function SiteLayout() {
  const { pathname } = useLocation();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    if (navigation !== "POP") window.scrollTo(0, 0);
  }, [pathname, navigation]);

  return (
    <div className="app-shell">
      <a className="site-skip" href="#main-content">Skip to content</a>
      <Navbar />
      {walkthroughFixture && <p className="walkthrough-banner" role="status">
        Test walkthrough · Questions and scores are scripted. Use a fictional résumé.
      </p>}
      <Outlet />
    </div>
  );
}

function GuestOnly({ children }) {
  return authService.isAuthenticated() ? <Navigate to="/profile" replace /> : children;
}

function WakeInterviewApi() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (['/login', '/signup', '/upload-cv'].includes(pathname.replace(/\/+$/, '').toLowerCase())) {
      wakeInterviewApi();
    }
  }, [pathname]);
  return null;
}

function App() {
  return (
    <Router>
      <WakeInterviewApi />
      <Toaster position="top-right" />
      <Routes>
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
        <Route element={<SiteLayout />}>
          <Route path="/demo" element={<Demo />} />
          <Route path="/" element={<Home />} />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/upload-cv"
            element={
              <ProtectedRoute>
                <UploadCV />
              </ProtectedRoute>
            }
          />
          <Route
            path="/interview"
            element={
              <ProtectedRoute>
                <Interview />
              </ProtectedRoute>
            }
          />
          <Route
            path="/report"
            element={
              <ProtectedRoute>
                <Report />
              </ProtectedRoute>
            }
          />
          <Route
            path="/report/:sessionId"
            element={
              <ProtectedRoute>
                <Report />
              </ProtectedRoute>
            }
          />
        </Route>
      </Routes>
    </Router>
  );
}

export default App;
