import { ROLE_DISCLAIMER } from "@/server/auth";

// The footer disclaimer (GI-17). The sentence about the role switcher comes
// from ROLE_DISCLAIMER (GI-15), so it is stated in one place.

export function AppFooter() {
  return (
    <footer className="mx-auto w-full max-w-content px-4 pt-2 pb-8 text-xs text-muted sm:px-8">
      Demo build · synthetic data only · {ROLE_DISCLAIMER}
    </footer>
  );
}
