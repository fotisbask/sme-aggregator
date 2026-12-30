import { Link } from "react-router";
import type { FoundProfile, ProfileSummary } from "../api.ts";
import { regionLabel, sectorLabel, TYPE_LABELS } from "../labels.ts";
import { BookmarkButton } from "./BookmarkButton.tsx";
import { Skills } from "./Skills.tsx";

export function ProfileFacts({ profile }: { profile: ProfileSummary }) {
  return (
    <ul className="facts">
      <li className="type">{TYPE_LABELS[profile.type]}</li>
      {profile.sector && <li>{sectorLabel(profile.sector)}</li>}
      {profile.region && <li>{regionLabel(profile.region)}</li>}
      <li>από {profile.source.name}</li>
    </ul>
  );
}

export function ProfileRow({ profile }: { profile: FoundProfile }) {
  const path = `/profiles/${profile.id}`;
  return (
    <article className="profile-row">
      <div className="profile-row-main">
        <h2>
          <Link to={path}>{profile.name}</Link>
        </h2>
        <ProfileFacts profile={profile} />
        {profile.match === "meaning" && <p className="match-note">Ταιριάζει στο νόημα, όχι στις λέξεις</p>}
        {profile.description && <p className="clamp">{profile.description}</p>}
        <div className="skill-pair">
          <Skills kind="offer" label="Προσφέρει" skills={profile.skillsOffered} />
          <Skills kind="need" label="Ψάχνει" skills={profile.skillsNeeded} />
        </div>
      </div>
      <div className="profile-row-actions">
        <Link className="button secondary" to={path} aria-label={`Λεπτομέρειες για ${profile.name}`}>
          Λεπτομέρειες
        </Link>
        <BookmarkButton profileId={profile.id} name={profile.name} />
      </div>
    </article>
  );
}
