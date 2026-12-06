import { Link, useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';

export default function Navbar() {
  const navigate = useNavigate();
  const signedIn = authService.isAuthenticated();

  return (
    <header className="site-header">
      <nav className="site-nav" aria-label="Main navigation">
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
          <span>Interview<span className="brand-secondary"> Navigator</span></span>
        </Link>
        <div className="nav-actions">
          {signedIn ? (
            <>
              <Link to="/profile">My practice</Link>
              <button className="button button-quiet" onClick={() => {
                authService.logout();
                navigate('/');
              }}>Log out</button>
            </>
          ) : (
            <>
              <Link to="/login">Log in</Link>
              <Link className="button button-small" to="/signup">Sign up</Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}

