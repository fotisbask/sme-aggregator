import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from "react-router";
import { useLogout, useUser } from "../session.ts";

function Logo() {
  return (
    <svg className="logo-mark" viewBox="0 0 38 26" aria-hidden="true">
      <circle className="fill-offer" cx="13" cy="13" r="12" />
      <circle className="fill-need" cx="25" cy="13" r="12" />
      <path className="fill-match" d="M19 2.61a12 12 0 0 1 0 20.78 12 12 0 0 1 0-20.78z" />
    </svg>
  );
}

export function Layout() {
  const { data: user } = useUser();
  const logout = useLogout();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <>
      <a className="skip-link" href="#content">
        Μετάβαση στο περιεχόμενο
      </a>
      <header className="site-header">
        <div className="container header-row">
          <Link className="logo" to="/">
            <Logo />
            Ταίρι
          </Link>
          <button
            type="button"
            className="menu-button"
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? "Κλείσιμο" : "Μενού"}
          </button>
          <nav id="site-menu" className={menuOpen ? "menu open" : "menu"} aria-label="Κύριο μενού">
            <NavLink to="/search">Αναζήτηση</NavLink>
            <NavLink to="/analytics">Στατιστικά</NavLink>
            {user && <NavLink to="/saved">Αποθηκευμένα</NavLink>}
            {user && <NavLink to="/my-profiles">Τα προφίλ μου</NavLink>}
            {user?.role === "admin" && <NavLink to="/admin">Πηγές</NavLink>}
            <span className="menu-end">
              {user ? (
                <>
                  <NavLink to="/account">Λογαριασμός</NavLink>
                  <button type="button" className="link-button" onClick={() => logout.mutate()}>
                    Αποσύνδεση
                  </button>
                </>
              ) : (
                <>
                  <NavLink to="/login">Σύνδεση</NavLink>
                  <Link className="button small" to="/register">
                    Εγγραφή
                  </Link>
                </>
              )}
            </span>
          </nav>
        </div>
      </header>
      <main id="content" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-row">
          <p>
            Φοιτητική εργασία για το Smart-Helix Hackathon. Τα προφίλ των πλατφορμών είναι συνθετικά και δεν αντιστοιχούν
            σε πραγματικά πρόσωπα ή επιχειρήσεις.
          </p>
          <a href="/docs/">Τεκμηρίωση API</a>
        </div>
      </footer>
      <ScrollRestoration />
    </>
  );
}
