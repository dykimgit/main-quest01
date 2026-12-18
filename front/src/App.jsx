import { Routes, Route } from 'react-router-dom';
import { AuthProvider } from './components/AuthProvider.jsx';
import { RequireProfile, RequireSession, PublicOnly } from './components/Guards.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import ProfileSetup from './pages/ProfileSetup.jsx';
import Home from './pages/Home.jsx';
import Read from './pages/Read.jsx';
import Quiz from './pages/Quiz.jsx';
import Result from './pages/Result.jsx';
import Stats from './pages/Stats.jsx';
import Ranking from './pages/Ranking.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<PublicOnly />}>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
        </Route>
        <Route element={<RequireSession />}>
          <Route path="/profile-setup" element={<ProfileSetup />} />
        </Route>
        <Route element={<RequireProfile />}>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/train/:attemptId/read" element={<Read />} />
            <Route path="/train/:attemptId/quiz" element={<Quiz />} />
            <Route path="/train/:attemptId/result" element={<Result />} />
            <Route path="/stats" element={<Stats />} />
            <Route path="/ranking" element={<Ranking />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  );
}
