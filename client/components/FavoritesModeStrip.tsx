import { favoritesModeEmptyLinesDisplayParts } from "@config/favorite-routes-messages";
import { sortSimRouteShortNames } from "@config/scope";
import { useRouteFavorites } from "../lib/favorites";
import { useScene } from "../shell/scene";
import { RoutePillLink } from "./ui/RoutePill";
import { IconStar } from "./ui/Icons";

/**
 * Shown on the map while favorites mode is on: your favorite lines with their live state,
 * so a favorite with no service right now is called out rather than just looking grey.
 */
export function FavoritesModeStrip() {
  const { showFavoritesOnly, activeRoutes, lineFilter } = useScene();
  const { favorites } = useRouteFavorites();
  if (!showFavoritesOnly || lineFilter.length) return null;

  if (favorites.length === 0) {
    const { lead, nowrap } = favoritesModeEmptyLinesDisplayParts();
    return (
      <p class="favorites-strip favorites-strip--empty" role="status">
        <IconStar filled class="favorites-strip__star" />
        <span class="favorites-strip__empty-copy">
          {lead}
          <span class="favorites-strip__phrase">{nowrap}</span>
        </span>
      </p>
    );
  }

  const ordered = sortSimRouteShortNames(favorites);
  const running = activeRoutes ? ordered.filter((r) => activeRoutes.has(r)) : ordered;
  const idle = activeRoutes ? ordered.filter((r) => !activeRoutes.has(r)) : [];

  return (
    <div class="favorites-strip" role="group" aria-label="Favorite lines" data-testid="favorites-strip">
      <IconStar filled class="favorites-strip__star" />
      {running.map((route) => (
        <RoutePillLink key={route} route={route} size="badge" />
      ))}
      {idle.length ? (
        <span class="favorites-strip__idle" data-testid="favorites-strip-idle">
          <span class="favorites-strip__idle-label">Not running</span>
          {idle.map((route) => (
            <RoutePillLink key={route} route={route} size="badge" running={false} />
          ))}
        </span>
      ) : null}
    </div>
  );
}
