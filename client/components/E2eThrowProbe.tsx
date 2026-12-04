/** Test-only: throws when `?e2e_throw=1` is in the URL. */
export function E2eThrowProbe() {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    if (params.get("e2e_throw") === "1") {
      throw new Error("E2E probe throw");
    }
  }
  return null;
}