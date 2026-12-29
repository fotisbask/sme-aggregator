import { Link } from "react-router";
import type { Match, ProfileSummary } from "../api.ts";
import { formatPercent, regionLabel, TYPE_LABELS } from "../labels.ts";

function Side({ profile, needs }: { profile: ProfileSummary; needs: string[] }) {
  return (
    <div className="circle-text">
      <Link to={`/profiles/${profile.id}`}>{profile.name}</Link>
      <span>{TYPE_LABELS[profile.type]}</span>
      {profile.region && <span>{regionLabel(profile.region)}</span>}
      <span className="circle-need">ψάχνει {needs.join(", ")}</span>
    </div>
  );
}

export function MatchCircles({ match }: { match: Match }) {
  return (
    <figure className="match-circles">
      <div className="circle first">
        <Side profile={match.first} needs={match.secondOffers} />
      </div>
      <div className="circle second">
        <Side profile={match.second} needs={match.firstOffers} />
      </div>
      <div className="lens">
        <strong>{formatPercent(match.score)}</strong>
        <span>ταιριάζουν</span>
      </div>
    </figure>
  );
}
