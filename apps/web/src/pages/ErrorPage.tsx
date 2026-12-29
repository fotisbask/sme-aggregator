import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <div className="container page narrow">
      <title>Δεν βρέθηκε | Ταίρι</title>
      <h1>Αυτή η σελίδα δεν υπάρχει</h1>
      <p>Ο σύνδεσμος μπορεί να είναι παλιός ή λάθος γραμμένος.</p>
      <Link className="button" to="/search">
        Πήγαινε στην αναζήτηση
      </Link>
    </div>
  );
}

export function ErrorPage() {
  return (
    <div className="container page narrow">
      <title>Σφάλμα | Ταίρι</title>
      <h1>Η σελίδα δεν μπόρεσε να εμφανιστεί</h1>
      <p>Κάνε ανανέωση. Αν συμβεί ξανά, γύρνα στην αρχική.</p>
      <a className="button" href="/">
        Αρχική
      </a>
    </div>
  );
}
