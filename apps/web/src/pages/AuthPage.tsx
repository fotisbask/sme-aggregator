import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { api } from "../api.ts";
import { Field } from "../components/Field.tsx";
import { safeReturnPath } from "../links.ts";
import { useUser } from "../session.ts";

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const isLogin = mode === "login";
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const { data: user } = useUser();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const submit = useMutation({
    mutationFn: isLogin ? api.login : api.register,
    onSuccess: ({ user }) => {
      setPassword("");
      queryClient.setQueryData(["me"], user);
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
  });

  if (user) return <Navigate to={safeReturnPath(params.get("next"))} replace />;

  const title = isLogin ? "Σύνδεση" : "Νέος λογαριασμός";
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit.mutate({ email, password });
  };

  return (
    <div className="container page narrow">
      <title>{`${title} | Ταίρι`}</title>
      <h1>{title}</h1>
      <form className="form" onSubmit={onSubmit}>
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Field
          label="Κωδικός"
          type="password"
          autoComplete={isLogin ? "current-password" : "new-password"}
          required
          minLength={isLogin ? undefined : 12}
          maxLength={128}
          hint={isLogin ? undefined : "Τουλάχιστον 12 χαρακτήρες. Μια φράση με 4 λέξεις θυμάται εύκολα και μαντεύεται δύσκολα."}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {submit.error && (
          <p className="notice error" role="alert">
            {submit.error.message}
          </p>
        )}
        <button type="submit" className="button" disabled={submit.isPending}>
          {isLogin ? "Σύνδεση" : "Δημιουργία λογαριασμού"}
        </button>
      </form>
      <p>
        {isLogin ? "Δεν έχεις λογαριασμό; " : "Έχεις ήδη λογαριασμό; "}
        <Link to={`${isLogin ? "/register" : "/login"}?${params}`}>{isLogin ? "Κάνε εγγραφή" : "Κάνε σύνδεση"}</Link>
      </p>
    </div>
  );
}
