import { IconStar } from "./ui/Icons";
import { pop } from "../lib/motion";
import { useRouteFavorites } from "../lib/favorites";

/** Star toggle on the route page header for favoriting a SIM route. */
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
        if (!saved) pop(e.currentTarget.querySelector("svg"));
      }}
    >
      <IconStar filled={saved} />
    </button>
  );
}