import { type Static, Type } from "typebox";
import { ProfileSummary } from "../profiles/schemas.ts";

export const PersonalRecommendation = Type.Object({
  ...ProfileSummary.properties,
  because: Type.Union([Type.Object({ id: Type.String(), name: Type.String(), saved: Type.Boolean() }), Type.Null()], {
    description: "Το προφίλ που οδήγησε στην πρόταση, ή null αν προέκυψε από χρήστες με παρόμοια ενδιαφέροντα",
  }),
});

export const Personalization = Type.Object({
  enabled: Type.Boolean(),
  viewedProfiles: Type.Integer({ description: "Πόσα προφίλ υπάρχουν στο ιστορικό προβολών" }),
});

export const PersonalizationChange = Type.Object({ enabled: Type.Boolean() });

export type PersonalRecommendation = Static<typeof PersonalRecommendation>;
export type Personalization = Static<typeof Personalization>;
