import type { User } from "../../api/src/auth/schemas.ts";
import type { Personalization, PersonalRecommendation } from "../../api/src/personalization/schemas.ts";
import type {
  Facets,
  FoundProfile,
  ProfileDetails as ApiProfileDetails,
  ProfileInput,
  ProfileSummary,
} from "../../api/src/profiles/schemas.ts";
import type { Benchmark as ApiBenchmark } from "../../api/src/recommendations/benchmark.ts";
import type { Cluster, Match, Partner, SimilarProfile } from "../../api/src/recommendations/schemas.ts";
import type { Source as ApiSource, SyncMode } from "../../api/src/sync/schemas.ts";

type Json<T> = T extends Date
  ? string
  : T extends (infer Item)[]
    ? Json<Item>[]
    : T extends object
      ? { [Key in keyof T]: Json<T[Key]> }
      : T;

export type ProfileDetails = Json<ApiProfileDetails>;
export type Benchmark = Json<ApiBenchmark>;
export type Source = Json<ApiSource>;
export type {
  Cluster,
  Facets,
  FoundProfile,
  Match,
  Partner,
  Personalization,
  PersonalRecommendation,
  ProfileInput,
  ProfileSummary,
  SimilarProfile,
  SyncMode,
  User,
};

export type ProfilePage = { items: ProfileSummary[]; page: number; pageSize: number; total: number };
export type JobStatus = { jobId: string; state: string; result: Record<string, number> | null; error: string | null };
export type Credentials = { email: string; password: string };

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Δεν υπάρχει σύνδεση με τον server. Έλεγξε ότι τρέχει και δοκίμασε ξανά.");
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.message ?? "Κάτι πήγε στραβά. Δοκίμασε ξανά.");
  return data as T;
}

const id = encodeURIComponent;

export const api = {
  profiles: (query: string) => send<ProfilePage>("GET", `/profiles?${query}`),
  facets: () => send<Facets>("GET", "/profiles/facets"),
  profile: (profileId: string) => send<ProfileDetails>("GET", `/profiles/${id(profileId)}`),
  similar: (profileId: string) => send<SimilarProfile[]>("GET", `/profiles/${id(profileId)}/similar?limit=6`),
  partners: (profileId: string) => send<Partner[]>("GET", `/profiles/${id(profileId)}/partners?limit=6`),
  clusters: () => send<Cluster[]>("GET", "/clusters"),
  benchmark: () => send<Benchmark>("GET", "/search-benchmark"),
  bestMatches: () => send<Match[]>("GET", "/matches/best?limit=5"),

  me: () => send<{ user: User | null }>("GET", "/auth/me").then((response) => response.user),
  login: (body: Credentials) => send<{ user: User }>("POST", "/auth/login", body),
  register: (body: Credentials) => send<{ user: User }>("POST", "/auth/register", body),
  logout: () => send<void>("POST", "/auth/logout"),
  changePassword: (body: { currentPassword: string; newPassword: string }) => send<void>("PUT", "/auth/password", body),
  deleteAccount: (password: string) => send<void>("DELETE", "/auth/account", { password }),

  bookmarks: () => send<ProfileSummary[]>("GET", "/bookmarks"),
  addBookmark: (profileId: string) => send<void>("PUT", `/bookmarks/${id(profileId)}`),
  removeBookmark: (profileId: string) => send<void>("DELETE", `/bookmarks/${id(profileId)}`),

  recordView: (profileId: string) => send<void>("POST", `/profiles/${id(profileId)}/views`),
  myRecommendations: () => send<PersonalRecommendation[]>("GET", "/my/recommendations?limit=6"),
  personalization: () => send<Personalization>("GET", "/my/personalization"),
  setPersonalization: (enabled: boolean) => send<Personalization>("PUT", "/my/personalization", { enabled }),

  myProfiles: () => send<ProfileSummary[]>("GET", "/my/profiles"),
  createProfile: (body: ProfileInput) => send<ProfileDetails>("POST", "/profiles", body),
  updateProfile: (profileId: string, body: ProfileInput) => send<ProfileDetails>("PUT", `/profiles/${id(profileId)}`, body),
  deleteProfile: (profileId: string) => send<void>("DELETE", `/profiles/${id(profileId)}`),

  sources: () => send<Source[]>("GET", "/sources"),
  startSync: (source: string, mode: SyncMode) => send<{ jobId: string }>("POST", `/sync/${id(source)}?mode=${mode}`),
  job: (jobId: string) => send<JobStatus>("GET", `/sync/jobs/${id(jobId)}`),
};
