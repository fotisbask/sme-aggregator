import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { api, ApiError, type Partner, type ProfileDetails, type SimilarProfile } from "../api.ts";
import { BookmarkButton } from "../components/BookmarkButton.tsx";
import { ProfileFacts } from "../components/ProfileRow.tsx";
import { Skills } from "../components/Skills.tsx";
import { ErrorMessage, Loading } from "../components/Status.tsx";
import { clusterLabel, formatDate, formatPercent, languageLabel, regionLabel, TYPE_LABELS } from "../labels.ts";
import { safeEmail, safeUrl } from "../links.ts";
import { useUser } from "../session.ts";
import { NotFoundPage } from "./ErrorPage.tsx";

export function ProfilePage() {
  const { id = "" } = useParams();
  const { data: profile, error } = useQuery({ queryKey: ["profile", id], queryFn: () => api.profile(id) });
  const partners = useQuery({ queryKey: ["partners", id], queryFn: () => api.partners(id), enabled: Boolean(profile) });
  const similar = useQuery({ queryKey: ["similar", id], queryFn: () => api.similar(id), enabled: Boolean(profile) });

  const { data: user } = useUser();
  const queryClient = useQueryClient();
  const viewedId = user && profile && !profile.editable ? profile.id : null;
  useEffect(() => {
    if (!viewedId) return;
    api.recordView(viewedId).then(
      () => ["my-recommendations", "personalization"].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      () => {},
    );
  }, [viewedId, queryClient]);

  if (error instanceof ApiError && [400, 404].includes(error.status)) return <NotFoundPage />;
  if (error) return <ErrorMessage error={error} />;
  if (!profile) return <Loading />;

  return (
    <article>
      <title>{`${profile.name} | Ταίρι`}</title>
      <header className="container profile-header">
        <div>
          <h1>{profile.name}</h1>
          <ProfileFacts profile={profile} />
        </div>
        <div className="actions">
          {profile.editable && (
            <Link className="button secondary" to={`/my-profiles/${profile.id}/edit`}>
              Επεξεργασία
            </Link>
          )}
          <BookmarkButton profileId={profile.id} name={profile.name} />
        </div>
      </header>

      <div className="exchange">
        <div className="exchange-offer">
          <div>
            <h2>Προσφέρει</h2>
            <SkillLines skills={profile.skillsOffered} empty="Δεν έχει δηλώσει δεξιότητες" />
          </div>
        </div>
        <div className="exchange-need">
          <div>
            <h2>Ψάχνει</h2>
            <SkillLines skills={profile.skillsNeeded} empty="Δεν έχει δηλώσει ανάγκες" />
          </div>
        </div>
      </div>

      <div className="container profile-body">
        <div>
          <section>
            <h2>Πιθανοί συνεργάτες</h2>
            <p className="section-intro">
              {profile.skillsNeeded.length > 0
                ? "Έχουν κάτι που ψάχνει το προφίλ. Πιο ψηλά όσοι χρειάζονται και κάτι από όσα προσφέρει."
                : "Ψάχνουν κάτι από όσα προσφέρει το προφίλ."}
            </p>
            {partners.error && <ErrorMessage error={partners.error} />}
            {partners.data && <Partners partners={partners.data} />}
          </section>
          <section>
            <h2>Παρόμοια προφίλ</h2>
            <p className="section-intro">Κάνουν παρόμοια δουλειά, με βάση την περιγραφή, τις υπηρεσίες και τις δεξιότητες.</p>
            {similar.error && <ErrorMessage error={similar.error} />}
            {similar.data && <Similar profiles={similar.data} />}
          </section>
        </div>
        <aside className="about">
          <About profile={profile} />
        </aside>
      </div>
    </article>
  );
}

function SkillLines({ skills, empty }: { skills: string[]; empty: string }) {
  if (skills.length === 0) return <p>{empty}</p>;
  return (
    <ul>
      {skills.map((skill) => (
        <li key={skill}>{skill}</li>
      ))}
    </ul>
  );
}

const NOT_COMPUTED = "Δεν υπάρχουν ακόμα προτάσεις για αυτό το προφίλ. Υπολογίζονται στην επόμενη εκτέλεση της ανάλυσης.";

function Partners({ partners }: { partners: Partner[] }) {
  if (partners.length === 0) return <p className="muted">{NOT_COMPUTED}</p>;
  return (
    <ol className="recommendations">
      {partners.map((partner) => (
        <li key={partner.id}>
          <div>
            <h3>
              <Link to={`/profiles/${partner.id}`}>{partner.name}</Link>
            </h3>
            <ul className="facts">
              <li>{TYPE_LABELS[partner.type]}</li>
              {partner.region && <li>{regionLabel(partner.region)}</li>}
            </ul>
            <div className="reasons">
              <Skills kind="match" label="Προσφέρει αυτό που λείπει" skills={partner.partnerOffers} />
              <Skills kind="match" label="Χρειάζεται σε αντάλλαγμα" skills={partner.partnerNeeds} />
            </div>
          </div>
          <strong className="score">{formatPercent(partner.score)}</strong>
        </li>
      ))}
    </ol>
  );
}

function Similar({ profiles }: { profiles: SimilarProfile[] }) {
  if (profiles.length === 0) return <p className="muted">{NOT_COMPUTED}</p>;
  return (
    <ol className="recommendations">
      {profiles.map((profile) => (
        <li key={profile.id}>
          <div>
            <h3>
              <Link to={`/profiles/${profile.id}`}>{profile.name}</Link>
            </h3>
            <ul className="facts">
              <li>{TYPE_LABELS[profile.type]}</li>
              {profile.region && <li>{regionLabel(profile.region)}</li>}
            </ul>
            <Skills kind="offer" label="Προσφέρει" skills={profile.skillsOffered} />
          </div>
          <strong className="score plain">{formatPercent(profile.score)}</strong>
        </li>
      ))}
    </ol>
  );
}

function About({ profile }: { profile: ProfileDetails }) {
  const original = safeUrl(profile.profileUrl);
  const website = safeUrl(profile.publicContact.website);
  const email = safeEmail(profile.publicContact.email);
  const rate = profile.attributes.hourly_rate_eur;
  return (
    <>
      <h2>Σχετικά</h2>
      <p>{profile.description || "Δεν υπάρχει περιγραφή."}</p>
      <dl>
        {profile.services.length > 0 && (
          <>
            <dt>Υπηρεσίες και προϊόντα</dt>
            <dd>{profile.services.join(", ")}</dd>
          </>
        )}
        {profile.cluster && (
          <>
            <dt>Ομάδα</dt>
            <dd>
              <Link to={`/search?cluster=${profile.cluster.id}`}>{clusterLabel(profile.cluster.label)}</Link>
            </dd>
          </>
        )}
        {profile.companySize && (
          <>
            <dt>Εργαζόμενοι</dt>
            <dd>{profile.companySize}</dd>
          </>
        )}
        {typeof rate === "number" && (
          <>
            <dt>Ωριαία χρέωση</dt>
            <dd>{rate} €</dd>
          </>
        )}
        {profile.languages.length > 0 && (
          <>
            <dt>Γλώσσες</dt>
            <dd>{profile.languages.map(languageLabel).join(", ")}</dd>
          </>
        )}
        {(website || email) && (
          <>
            <dt>Επικοινωνία</dt>
            {website && (
              <dd>
                <a href={website} target="_blank" rel="noopener noreferrer nofollow">
                  {new URL(website).hostname}
                </a>
              </dd>
            )}
            {email && (
              <dd>
                <a href={`mailto:${email}`}>{email}</a>
              </dd>
            )}
          </>
        )}
        <dt>Πηγή</dt>
        <dd>{profile.source.name}</dd>
        <dt>Τελευταία ενημέρωση</dt>
        <dd>{formatDate(profile.sourceUpdatedAt ?? profile.updatedAt)}</dd>
      </dl>
      {original && (
        <a className="button secondary" href={original} target="_blank" rel="noopener noreferrer nofollow">
          Αρχικό προφίλ
        </a>
      )}
    </>
  );
}
