import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api, type ProfileDetails, type ProfileInput } from "../api.ts";
import { Field } from "../components/Field.tsx";
import { SkillInput } from "../components/SkillInput.tsx";
import { ErrorMessage, Loading } from "../components/Status.tsx";
import { REGION_LABELS, SECTOR_LABELS, TYPE_LABELS } from "../labels.ts";

type FormValues = Required<ProfileInput>;

const EMPTY: FormValues = {
  type: "freelancer",
  name: "",
  profileUrl: "",
  description: "",
  sector: "",
  region: "",
  services: [],
  skillsOffered: [],
  skillsNeeded: [],
};

function toForm(profile: ProfileDetails): FormValues {
  const { type, name, profileUrl, description, sector, region, services, skillsOffered, skillsNeeded } = profile;
  return { type, name, profileUrl, description, sector: sector ?? "", region: region ?? "", services, skillsOffered, skillsNeeded };
}

export function ProfileFormPage() {
  const { id } = useParams();
  const { data: profile, error } = useQuery({
    queryKey: ["profile", id],
    queryFn: () => api.profile(id!),
    enabled: Boolean(id),
  });
  if (error) return <ErrorMessage error={error} />;
  if (id && !profile) return <Loading />;
  if (profile && !profile.editable) return <ErrorMessage error={new Error("Μπορείς να αλλάξεις μόνο τα δικά σου προφίλ.")} />;
  return <ProfileForm id={id} initial={profile ? toForm(profile) : EMPTY} />;
}

function ProfileForm({ id, initial }: { id?: string; initial: FormValues }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initial);
  const [services, setServices] = useState(initial.services.join(", "));
  const { data: facets } = useQuery({ queryKey: ["facets"], queryFn: api.facets });
  const suggestions = facets?.skill.map(({ value }) => value) ?? [];
  const set = (values: Partial<FormValues>) => setForm((current) => ({ ...current, ...values }));

  const save = useMutation({
    mutationFn: () => {
      const { sector, region, ...rest } = form;
      const input: ProfileInput = {
        ...rest,
        services: services.split(",").map((service) => service.trim()).filter(Boolean),
        ...(sector && { sector }),
        ...(region && { region }),
      };
      return id ? api.updateProfile(id, input) : api.createProfile(input);
    },
    onSuccess: async (profile) => {
      await queryClient.invalidateQueries();
      navigate(`/profiles/${profile.id}`);
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteProfile(id!),
    onSuccess: async () => {
      navigate("/my-profiles");
      queryClient.removeQueries({ queryKey: ["profile", id] });
      await queryClient.invalidateQueries();
    },
  });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  const onDelete = () => {
    if (window.confirm(`Να διαγραφεί οριστικά το προφίλ «${initial.name}»;`)) remove.mutate();
  };
  const problem = save.error ?? remove.error;

  return (
    <div className="container page narrow">
      <title>{id ? "Επεξεργασία προφίλ | Ταίρι" : "Νέο προφίλ | Ταίρι"}</title>
      <h1>{id ? "Επεξεργασία προφίλ" : "Νέο προφίλ"}</h1>
      <p>Το προφίλ θα είναι δημόσιο. Μη γράψεις στοιχεία που δεν θέλεις να βλέπουν όλοι.</p>
      <form className="form" onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="type">Τύπος</label>
          <select id="type" value={form.type} onChange={(e) => set({ type: e.target.value as FormValues["type"] })}>
            {Object.entries(TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <Field label="Όνομα ή επωνυμία" required maxLength={200} value={form.name} onChange={(e) => set({ name: e.target.value })} />
        <Field
          label="Σύνδεσμος"
          type="url"
          required
          maxLength={500}
          pattern="https?://.*"
          placeholder="https://"
          hint="Η ιστοσελίδα ή το δημόσιο προφίλ σου"
          value={form.profileUrl}
          onChange={(e) => set({ profileUrl: e.target.value })}
        />
        <div className="field">
          <label htmlFor="description">Περιγραφή</label>
          <textarea
            id="description"
            rows={5}
            maxLength={5000}
            value={form.description}
            onChange={(e) => set({ description: e.target.value })}
          />
        </div>
        <div className="field-pair">
          <Choice id="sector" label="Κλάδος" value={form.sector} options={SECTOR_LABELS} onChange={(sector) => set({ sector })} />
          <Choice id="region" label="Περιοχή" value={form.region} options={REGION_LABELS} onChange={(region) => set({ region })} />
        </div>
        <Field
          label="Υπηρεσίες ή προϊόντα"
          hint="Χώρισέ τα με κόμμα"
          value={services}
          onChange={(e) => setServices(e.target.value)}
        />
        <SkillInput
          kind="offer"
          label="Τι προσφέρεις"
          hint="Διάλεξε από τη λίστα όπου γίνεται, για να σε βρίσκει η ανάλυση. Πάτα Enter μετά από κάθε δεξιότητα."
          value={form.skillsOffered}
          suggestions={suggestions}
          onChange={(skillsOffered) => set({ skillsOffered })}
        />
        <SkillInput
          kind="need"
          label="Τι ψάχνεις"
          hint="Οι δεξιότητες που σου λείπουν"
          value={form.skillsNeeded}
          suggestions={suggestions}
          onChange={(skillsNeeded) => set({ skillsNeeded })}
        />
        {problem && (
          <p className="notice error" role="alert">
            {problem.message}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="button" disabled={save.isPending}>
            {id ? "Αποθήκευση αλλαγών" : "Δημοσίευση προφίλ"}
          </button>
          {id && (
            <button type="button" className="button danger" disabled={remove.isPending} onClick={onDelete}>
              Διαγραφή προφίλ
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

type ChoiceProps = {
  id: string;
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
};

function Choice({ id, label, value, options, onChange }: ChoiceProps) {
  const known = !value || value in options;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Δεν δηλώνω</option>
        {!known && <option value={value}>{value}</option>}
        {Object.entries(options).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
