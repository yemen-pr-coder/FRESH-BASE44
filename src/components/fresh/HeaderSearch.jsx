import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

// Header search. Submitting navigates to the search screen with the query in
// the URL, so a search result is linkable and the back button works.
export function HeaderSearch({ compact = false, className }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [q, setQ] = useState("");

  // Leaving the search screen clears the field.
  useEffect(() => {
    if (pathname !== "/search") setQ("");
  }, [pathname]);

  const submit = (event) => {
    event.preventDefault();
    const value = q.trim();
    navigate({ to: "/search", search: value ? { q: value } : {} });
  };

  return (
    <form onSubmit={submit} role="search" className={cn("relative flex items-center", className)}>
      <Search
        size={17}
        className="pointer-events-none absolute start-3 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder="ابحث عن فاكهة أو خضار..."
        aria-label="ابحث في المنتجات"
        className={cn(
          "w-full rounded-pill border border-border bg-card pe-9 ps-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-action focus:outline-none focus:ring-2 focus:ring-action/25",
          compact ? "h-11" : "h-10"
        )}
      />
      {q && (
        <button
          type="button"
          onClick={() => setQ("")}
          aria-label="مسح البحث"
          className="absolute end-1 grid h-8 w-8 place-items-center rounded-pill text-muted-foreground transition hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-action"
        >
          <X size={15} aria-hidden="true" />
        </button>
      )}
    </form>
  );
}