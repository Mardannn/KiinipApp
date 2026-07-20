import { useState, useEffect } from 'react';
import AuthScreen from './components/AuthScreen';
import Sidebar from './components/Sidebar';
import WardrobePage from './components/WardrobePage';
import StylistPage from './components/StylistPage';
import ShoppingPage from './components/ShoppingPage';
import HistoryPage from './components/HistoryPage';
import ProfilePage from './components/ProfilePage';
import PremiumPage from './components/PremiumPage';
import SupportPage from './components/SupportPage';
import StyleQuizPage from './components/StyleQuizPage';
import './App.css';

function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('kiinip_theme') || 'light');
  const [user, setUser] = useState(null);
  const [wardrobe, setWardrobe] = useState([]);
  const [history, setHistory] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [page, setPage] = useState('wardrobe');
  const [toast, setToast] = useState(null);
  const [showQuiz, setShowQuiz] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('kiinip_theme', theme);
  }, [theme]);

  function showToast(msg) { setToast(msg); setTimeout(() => setToast(null), 2500); }

  async function handleLogin(loggedUser, isNewRegistration) {
    setUser(loggedUser);
    if (isNewRegistration && !loggedUser.quiz_completed) setShowQuiz(true);
    // Load data from DB
    const [w, h, t] = await Promise.all([
      fetch(`/api/wardrobe/${loggedUser.id}`).then(r => r.json()),
      fetch(`/api/outfits/${loggedUser.id}`).then(r => r.json()),
      fetch(`/api/tickets/${loggedUser.id}`).then(r => r.json()),
    ]);
    setWardrobe(Array.isArray(w) ? w : []);
    setHistory(Array.isArray(h) ? h : []);
    setTickets(Array.isArray(t) ? t : []);
  }

  function handleLogout() {
    setUser(null); setWardrobe([]); setHistory([]); setTickets([]); setShowQuiz(false);
  }

  if (!user) return <AuthScreen onLogin={handleLogin} />;

  if (showQuiz) {
    return <StyleQuizPage user={user} setUser={setUser} showToast={showToast} onDone={() => setShowQuiz(false)} />;
  }

  return (
    <div className="layout">
      <Sidebar page={page} setPage={setPage} user={user} onLogout={handleLogout} theme={theme} setTheme={setTheme} />
      <div className="main">
        <div key={page} className="page-transition">
          {page === 'wardrobe' && <WardrobePage user={user} wardrobe={wardrobe} setWardrobe={setWardrobe} showToast={showToast} />}
          {page === 'stylist'  && <StylistPage user={user} wardrobe={wardrobe} history={history} setHistory={setHistory} showToast={showToast} />}
          {page === 'shopping' && <ShoppingPage user={user} wardrobe={wardrobe} showToast={showToast} setPage={setPage} />}
          {page === 'history'  && <HistoryPage user={user} history={history} setHistory={setHistory} showToast={showToast} />}
          {page === 'premium'  && <PremiumPage user={user} setUser={setUser} wardrobe={wardrobe} history={history} showToast={showToast} />}
          {page === 'support'  && <SupportPage user={user} tickets={tickets} setTickets={setTickets} showToast={showToast} />}
          {page === 'profile'  && <ProfilePage user={user} setUser={setUser} wardrobe={wardrobe} history={history} showToast={showToast} onLogout={handleLogout} />}
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

export default App;
