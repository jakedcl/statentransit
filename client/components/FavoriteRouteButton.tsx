import { IconStar } from "./ui/Icons";
import { useRouteFavorites } from "../lib/favorites";

/** Star toggle for favoriting a SIM route (route header or long-press elsewhere). */
export function FavoriteRouteButton({ route }: { route: string }) {
  const { isFavorite, toggle } = useRouteFavorites();
  const saved = isFavorite(route);
  const label = saved ? `Remove ${route} from favorites` : `Add ${route} to favorites`;
  return (
    <button
      type="button"
      class={`icon-btn favorite-route-btn${saved ? " favorite-route-btn--on" : ""}`}
      aria-label={label}
      title={saved ? "Favorited" : "Favorite route"}
      aria-pressed={saved}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(route);
      }}
    >
      <IconStar filled={saved} />
    </button>
  );
}