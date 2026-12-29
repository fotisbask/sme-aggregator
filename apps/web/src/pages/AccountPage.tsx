import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { api } from "../api.ts";
import { Field } from "../components/Field.tsx";
import { useSignedOut, useUser } from "../session.ts";

export function AccountPage() {
  const { data: user } = useUser();
  return (
    <div className="container page narrow">
      <title>Λογαριασμός | Ταίρι</title>
      <h1>Λογαριασμός</h1>
      <p>
        Συνδεδεμένος ως <strong>{user?.email}</strong>
      </p>
      <PersonalizationForm />
      <PasswordForm />
      <DeleteForm />
    </div>
  );
}

function PersonalizationForm() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["personalization"], queryFn: api.personalization });
  const change = useMutation({
    mutationFn: api.setPersonalization,
    onSuccess: (result) => {
      queryClient.setQueryData(["personalization"], result);
      queryClient.removeQueries({ queryKey: ["my-recommendations"] });
    },
  });
  if (!data) return null;
  return (
    <section className="form">
      <h2>Προσωπικές προτάσεις</h2>
      <p>
        {data.enabled
          ? "Θυμόμαστε ποια προφίλ ανοίγεις, για να σου προτείνουμε παρόμοια. Δεν τα βλέπει άλλος χρήστης. Αν τις κλείσεις, το ιστορικό σβήνεται οριστικά."
          : "Είναι κλειστές και δεν κρατάμε ιστορικό προβολών."}
      </p>
      {data.enabled && <p className="muted">Προφίλ στο ιστορικό: {data.viewedProfiles}</p>}
      {change.error && (
        <p className="notice error" role="alert">
          {change.error.message}
        </p>
      )}
      <button
        type="button"
        className="button secondary"
        disabled={change.isPending}
        onClick={() => change.mutate(!data.enabled)}
      >
        {data.enabled ? "Κλείσιμο και διαγραφή ιστορικού" : "Άνοιγμα προτάσεων"}
      </button>
    </section>
  );
}

function PasswordForm() {
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const change = useMutation({
    mutationFn: api.changePassword,
    onSuccess: () => {
      setCurrent("");
      setNew("");
    },
  });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate({ currentPassword, newPassword });
  };
  return (
    <form className="form" onSubmit={onSubmit}>
      <h2>Αλλαγή κωδικού</h2>
      <Field
        label="Τωρινός κωδικός"
        type="password"
        autoComplete="current-password"
        required
        maxLength={128}
        value={currentPassword}
        onChange={(event) => setCurrent(event.target.value)}
      />
      <Field
        label="Νέος κωδικός"
        type="password"
        autoComplete="new-password"
        required
        minLength={12}
        maxLength={128}
        hint="Τουλάχιστον 12 χαρακτήρες. Οι υπόλοιπες συσκευές θα αποσυνδεθούν."
        value={newPassword}
        onChange={(event) => setNew(event.target.value)}
      />
      {change.error && (
        <p className="notice error" role="alert">
          {change.error.message}
        </p>
      )}
      {change.isSuccess && (
        <p className="notice success" role="status">
          Ο κωδικός άλλαξε.
        </p>
      )}
      <button type="submit" className="button" disabled={change.isPending}>
        Αλλαγή κωδικού
      </button>
    </form>
  );
}

function DeleteForm() {
  const [password, setPassword] = useState("");
  const remove = useMutation({ mutationFn: () => api.deleteAccount(password), onSuccess: useSignedOut() });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    remove.mutate();
  };
  return (
    <form className="form" onSubmit={onSubmit}>
      <h2>Διαγραφή λογαριασμού</h2>
      <p>Σβήνονται οριστικά ο λογαριασμός, τα προφίλ που δημιούργησες, τα αποθηκευμένα και το ιστορικό σου.</p>
      <Field
        label="Κωδικός για επιβεβαίωση"
        type="password"
        autoComplete="current-password"
        required
        maxLength={128}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {remove.error && (
        <p className="notice error" role="alert">
          {remove.error.message}
        </p>
      )}
      <button type="submit" className="button danger" disabled={remove.isPending}>
        Οριστική διαγραφή
      </button>
    </form>
  );
}
