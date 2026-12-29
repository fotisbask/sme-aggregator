import { Link } from "react-router";
import { ProfileRow } from "../components/ProfileRow.tsx";
import { Empty, ErrorMessage, Loading } from "../components/Status.tsx";
import { useBookmarks } from "../session.ts";

export function SavedPage() {
  const { data, error, isPending } = useBookmarks();
  return (
    <div className="container page">
      <title>Αποθηκευμένα | Ταίρι</title>
      <h1>Αποθηκευμένα</h1>
      {isPending && <Loading />}
      {error && <ErrorMessage error={error} />}
      {data?.length === 0 && (
        <Empty title="Δεν έχεις αποθηκεύσει κανένα προφίλ">
          <p>Πάτησε «Αποθήκευση» σε όποιο προφίλ θέλεις να ξαναβρείς.</p>
          <Link className="button" to="/search">
            Πήγαινε στην αναζήτηση
          </Link>
        </Empty>
      )}
      {data?.map((profile) => (
        <ProfileRow key={profile.id} profile={profile} />
      ))}
    </div>
  );
}
