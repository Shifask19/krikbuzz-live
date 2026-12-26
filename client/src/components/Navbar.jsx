import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';

function initials(name) {
  if (!name) return '?';
  return name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handler(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  function handleLogout() {
    setOpen(false);
    logout();
    nav('/');
  }

  return (
    <nav className="navbar" role="navigation" aria-label="Main navigation">
      <Link to="/" className="nav-brand" aria-label="KrikBuzz Live home">
        🏏 <span className="brand-name">KrikBuzz</span>
        <span className="live-badge">LIVE</span>
      </Link>

      <div className="nav-actions">
        {user ? (
          <div className="nav-user-menu" ref={ref}>
            <button
              className="nav-avatar"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-haspopup="true"
              aria-label={`Account menu for ${user.name}`}
            >
              {initials(user.name)}
            </button>
            {open && (
              <div className="nav-dropdown" role="menu">
                <div className="nav-dropdown-name">
                  {user.name}
                  {user.role === 'admin' && <span style={{ color: 'var(--red)', marginLeft: 6, fontSize: '0.65rem' }}>ADMIN</span>}
                </div>
                <Link to="/" className="nav-dropdown-item" role="menuitem" onClick={() => setOpen(false)}>
                  🏠 Home
                </Link>
                <Link to="/match/demo" className="nav-dropdown-item" role="menuitem" onClick={() => setOpen(false)}>
                  🏏 Live Match
                </Link>
                <button className="nav-dropdown-item danger" role="menuitem" onClick={handleLogout}>
                  🚪 Sign out
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <Link to="/login" className="nav-btn">Log in</Link>
            <Link to="/signup" className="nav-btn primary">Sign up free</Link>
          </>
        )}
      </div>
    </nav>
  );
}
