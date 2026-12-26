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

describe('route output amounts', () => {
  it.each([
    ['0.000000000000000001', (1e-18).toLocaleString(undefined, { maximumFractionDigits: 18 })],
    ['9007199254740993', 9007199254740993n.toLocaleString()],
    ['1.23456789', (1.234568).toLocaleString(undefined, { maximumFractionDigits: 6 })],
    ['0', (0).toLocaleString()],
  ])('displays the quoted output %s', (expectedOutput, display) => {
    const html = renderToStaticMarkup(
      <RouteSelector
        routes={[{ ...routes[0], expectedOutput }]}
        selectedRouteId={routes[0].id}
        outputSymbol="ETH"
        onSelectRoute={() => {}}
      />
    );

    expect(html).toContain(`>${display} ETH<`);
  });
});
