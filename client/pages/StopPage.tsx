import { DEFAULT_STOP_FAVORITES } from "@config/favorites";
import { StopCard } from "../components/StopCard";
import { Link, useRoute } from "wouter";

export function StopPage() {
  const [, params] = useRoute("/stop/:id");
  const stopId = params?.id ?? "";
  const favorite =
    DEFAULT_STOP_FAVORITES.find((s) => s.stopId === stopId) ?? {
      stopId,
      label: `Stop ${stopId}`,
      subtitle: "MTA bus stop",
    };

  return (
  <>
    <p class="subtle">
      <Link href="/">← Home</Link>
    </p>
    <StopCard favorite={favorite} />
  </>
  );
}