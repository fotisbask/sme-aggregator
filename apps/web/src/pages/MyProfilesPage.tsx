import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api.ts";
import { ProfileRow } from "../components/ProfileRow.tsx";
import { Empty, ErrorMessage, Loading } from "../components/Status.tsx";

export function MyProfilesPage() {
  const { data, error, isPending } = useQuery({ queryKey: ["my-profiles"], queryFn: api.myProfiles });
  return (
    <div className="container page">
      <title>Τα προφίλ μου | Ταίρι</title>
      <div className="title-row">
        <h1>Τα προφίλ μου</h1>
        <Link className="button" to="/my-profiles/new">
          Νέο προφίλ
        </Link>
      </div>
      {isPending && <Loading />}
      {error && <ErrorMessage error={error} />}
      {data?.length === 0 && (
        <Empty title="Δεν έχεις φτιάξει προφίλ">
          <p>Γράψε τι προσφέρεις και τι ψάχνεις, για να σε βρίσκουν όσοι σου ταιριάζουν.</p>
        </Empty>
      )}
      {data?.map((profile) => (
        <ProfileRow key={profile.id} profile={profile} />
      ))}
    </div>
  );
}
