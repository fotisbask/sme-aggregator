import { type Static, Type } from "typebox";
import { ProfileSummary } from "../profiles/schemas.ts";

export const LimitQuery = Type.Object({ limit: Type.Integer({ minimum: 1, maximum: 50, default: 10 }) });

export const SimilarProfile = Type.Object({
  ...ProfileSummary.properties,
  rank: Type.Integer(),
  score: Type.Number(),
});

export const Partner = Type.Object({
  ...SimilarProfile.properties,
  partnerOffers: Type.Array(Type.String(), { description: "Όσα χρειάζεται το προφίλ και τα προσφέρει ο συνεργάτης" }),
  partnerNeeds: Type.Array(Type.String(), { description: "Όσα χρειάζεται ο συνεργάτης και τα προσφέρει το προφίλ" }),
});

export const Cluster = Type.Object({
  id: Type.Integer(),
  label: Type.String(),
  topTerms: Type.Array(Type.String()),
  profiles: Type.Integer(),
});

export const Match = Type.Object({
  score: Type.Number(),
  first: ProfileSummary,
  second: ProfileSummary,
  secondOffers: Type.Array(Type.String()),
  firstOffers: Type.Array(Type.String()),
});

export type Match = Static<typeof Match>;
export type SimilarProfile = Static<typeof SimilarProfile>;
export type Partner = Static<typeof Partner>;
export type Cluster = Static<typeof Cluster>;
