import { type Static, Type } from "typebox";

const Timestamp = Type.Unsafe<Date>({ type: "string", format: "date-time" });
const TextList = Type.Array(Type.String({ minLength: 1 }), { maxItems: 20 });

export const ProfileType = Type.Union([
  Type.Literal("sme"),
  Type.Literal("young_entrepreneur"),
  Type.Literal("freelancer"),
]);

export const ProfileQuery = Type.Object({
  q: Type.Optional(Type.String({ maxLength: 200, pattern: "^[^\\u0000]*$", description: "Λέξεις ή ελεύθερη περιγραφή αυτού που ψάχνεις" })),
  side: Type.Union([Type.Literal("offer"), Type.Literal("need")], {
    default: "offer",
    description: "offer: ποιος το προσφέρει, need: ποιος το χρειάζεται",
  }),
  type: Type.Optional(Type.Array(ProfileType)),
  sector: Type.Optional(TextList),
  region: Type.Optional(TextList),
  source: Type.Optional(TextList),
  skill: Type.Optional(Type.Array(Type.String({ minLength: 1 }), { maxItems: 20, description: "Πρέπει να τις προσφέρει όλες" })),
  cluster: Type.Optional(
    Type.Array(Type.Integer({ minimum: 0, maximum: 1000 }), { maxItems: 20, description: "Ομάδες από το clustering" }),
  ),
  page: Type.Integer({ minimum: 1, maximum: 100000, default: 1 }),
  pageSize: Type.Integer({ minimum: 1, maximum: 100, default: 20 }),
});

export const ProfileParams = Type.Object({ id: Type.String({ format: "uuid" }) });

const ShortText = Type.String({ minLength: 1, maxLength: 200, pattern: "\\S" });
const InputList = Type.Array(Type.String({ minLength: 1, maxLength: 100 }), { maxItems: 50 });

export const ProfileInput = Type.Object(
  {
    type: ProfileType,
    name: ShortText,
    profileUrl: Type.String({ pattern: "^https?://", maxLength: 500 }),
    description: Type.Optional(Type.String({ maxLength: 5000 })),
    sector: Type.Optional(ShortText),
    region: Type.Optional(ShortText),
    services: Type.Optional(InputList),
    skillsOffered: Type.Optional(InputList),
    skillsNeeded: Type.Optional(InputList),
  },
  { additionalProperties: false },
);

export const ProfileSummary = Type.Object({
  id: Type.String({ format: "uuid" }),
  type: ProfileType,
  name: Type.String(),
  description: Type.String(),
  sector: Type.Union([Type.String(), Type.Null()]),
  region: Type.Union([Type.String(), Type.Null()]),
  skillsOffered: Type.Array(Type.String()),
  skillsNeeded: Type.Array(Type.String()),
  source: Type.Object({ key: Type.String(), name: Type.String(), url: Type.String() }),
});

export const ProfileDetails = Type.Object({
  ...ProfileSummary.properties,
  profileUrl: Type.String(),
  services: Type.Array(Type.String()),
  languages: Type.Array(Type.String()),
  keywords: Type.Array(Type.String()),
  companySize: Type.Union([Type.String(), Type.Null()]),
  publicContact: Type.Record(Type.String(), Type.Unknown()),
  attributes: Type.Record(Type.String(), Type.Unknown()),
  cluster: Type.Union([Type.Object({ id: Type.Integer(), label: Type.String() }), Type.Null()]),
  isActive: Type.Boolean(),
  editable: Type.Boolean({ description: "Αν ο συνδεδεμένος χρήστης μπορεί να το αλλάξει" }),
  sourceUpdatedAt: Type.Union([Timestamp, Type.Null()]),
  updatedAt: Timestamp,
});

export const FoundProfile = Type.Object({
  ...ProfileSummary.properties,
  match: Type.Optional(
    Type.Union([Type.Literal("words"), Type.Literal("meaning")], {
      description: "Αν βρέθηκε επειδή γράφει τις λέξεις ή επειδή ταιριάζει στο νόημα",
    }),
  ),
});

export const ProfilePage = Type.Object({
  items: Type.Array(FoundProfile),
  page: Type.Integer(),
  pageSize: Type.Integer(),
  total: Type.Integer(),
});

const FacetValues = Type.Array(Type.Object({ value: Type.String(), label: Type.String(), count: Type.Integer() }));

export const Facets = Type.Object({
  type: FacetValues,
  sector: FacetValues,
  region: FacetValues,
  source: FacetValues,
  skill: FacetValues,
  need: FacetValues,
});

export const ErrorResponse = Type.Object({
  statusCode: Type.Integer(),
  error: Type.String(),
  message: Type.String(),
});

export type ProfileQuery = Static<typeof ProfileQuery>;
export type ProfileInput = Static<typeof ProfileInput>;
export type ProfileSummary = Static<typeof ProfileSummary>;
export type FoundProfile = Static<typeof FoundProfile>;
export type ProfileDetails = Static<typeof ProfileDetails>;
export type Facets = Static<typeof Facets>;
