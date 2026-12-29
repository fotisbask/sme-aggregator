import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, type PersonalRecommendation } from "../api.ts";
import { regionLabel, sectorLabel, TYPE_LABELS } from "../labels.ts";
import { useUser } from "../session.ts";
import { Skills } from "./Skills.tsx";

export function ForYou() {
  const { data: user } = useUser();
  const { data: profiles } = useQuery({
    queryKey: ["my-recommendations"],
    queryFn: api.myRecommendations,
    enabled: Boolean(user),
  });
  if (!user || !profiles?.length) return null;

  return (
    <section className="container page">
      <h2>Για σένα</h2>
      <p className="section-intro">Με βάση τα προφίλ που είδες και αποθήκευσες.</p>
      <ul className="for-you">
        {profiles.map((profile) => (
          <li key={profile.id}>
            <h3>
              <Link to={`/profiles/${profile.id}`}>{profile.name}</Link>
            </h3>
            <ul className="facts">
              <li>{TYPE_LABELS[profile.type]}</li>
              {profile.sector && <li>{sectorLabel(profile.sector)}</li>}
              {profile.region && <li>{regionLabel(profile.region)}</li>}
            </ul>
            <Skills kind="offer" label="Προσφέρει" skills={profile.skillsOffered} />
            <p className="reason">
              <Reason because={profile.because} />
            </p>
          </li>
        ))}
      </ul>
      <p className="muted">
        Μπορείς να κλείσεις τις προσωπικές προτάσεις από τον <Link to="/account">λογαριασμό</Link> σου.
      </p>
    </section>
  );
}

function Reason({ because }: Pick<PersonalRecommendation, "because">) {
  if (!because) return "Αρέσει σε όσους έχουν παρόμοια ενδιαφέροντα με εσένα";
  return (
    <>
      Επειδή {because.saved ? "αποθήκευσες" : "είδες"} το προφίλ{" "}
      <Link to={`/profiles/${because.id}`}>{because.name}</Link>
    </>
  );
}
