import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RouteSelector } from '@/components/RouteSelector';
import { getToken } from '@/config/tokens';
import { buildDeterministicFixtureRoutes } from '@/lib/multiHopRouter';

const routes = buildDeterministicFixtureRoutes(getToken('usdc')!, getToken('usdt')!, '1', 42161).slice(0, 2);

function pressedStates(selectedRouteId: string | null, disabled = false) {
  const html = renderToStaticMarkup(
    <RouteSelector
      routes={routes}
      selectedRouteId={selectedRouteId}
      disabled={disabled}
      onSelectRoute={() => {}}
    />
  );

  return html.match(/<button[^>]*>/g)?.map(button => button.match(/aria-pressed="(true|false)"/)?.[1]);
}

describe('route selection', () => {
  it('marks only the selected route as pressed, even when disabled', () => {
    expect(pressedStates(routes[0].id)).toEqual(['true', 'false']);
    expect(pressedStates(routes[1].id)).toEqual(['false', 'true']);
    expect(pressedStates(routes[1].id, true)).toEqual(['false', 'true']);
  });

  it('marks both routes as unpressed when there is no selection', () => {
    expect(pressedStates(null)).toEqual(['false', 'false']);
  });
});
