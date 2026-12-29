import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api } from "./api.ts";

export function useUser() {
  return useQuery({ queryKey: ["me"], queryFn: api.me, staleTime: 5 * 60_000 });
}

export function useSignedOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    await navigate("/");
    queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== "me" });
    queryClient.setQueryData(["me"], null);
  };
}

export function useLogout() {
  return useMutation({ mutationFn: api.logout, onSuccess: useSignedOut() });
}

export function useBookmarks() {
  const { data: user } = useUser();
  return useQuery({ queryKey: ["bookmarks"], queryFn: api.bookmarks, enabled: Boolean(user) });
}
