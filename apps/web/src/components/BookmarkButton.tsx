import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { api } from "../api.ts";
import { useBookmarks, useUser } from "../session.ts";

export function BookmarkButton({ profileId, name }: { profileId: string; name: string }) {
  const { data: user } = useUser();
  const { data: bookmarks } = useBookmarks();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const saved = bookmarks?.some((profile) => profile.id === profileId) ?? false;

  const toggle = useMutation({
    mutationFn: () => (saved ? api.removeBookmark(profileId) : api.addBookmark(profileId)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-recommendations"] });
      return queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
    },
  });

  const onClick = () => {
    if (user) toggle.mutate();
    else navigate(`/login?next=${encodeURIComponent(pathname + search)}`);
  };

  return (
    <button
      type="button"
      className={saved ? "button quiet saved" : "button quiet"}
      aria-pressed={saved}
      aria-label={saved ? `Αφαίρεση του ${name} από τα αποθηκευμένα` : `Αποθήκευση του ${name}`}
      disabled={toggle.isPending}
      onClick={onClick}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M3.5 1.5h9v13L8 11l-4.5 3.5z" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" />
      </svg>
      {saved ? "Αποθηκευμένο" : "Αποθήκευση"}
    </button>
  );
}
