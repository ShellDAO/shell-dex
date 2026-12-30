import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RouteSelector } from '@/components/RouteSelector';
import { getToken } from '@/config/tokens';
import { buildDeterministicFixtureRoutes, discoverMultiHopRoutes } from '@/lib/multiHopRouter';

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
  it('distinguishes outputs one wei apart while keeping other routes compact', () => {
    const outputs = ['1.000000000000000001', '1.000000000000000002', '1.23456789'];
    const alternatives = discoverMultiHopRoutes(
      outputs.map(outputAmount => ({ outputAmount })),
      getToken('usdc')!, getToken('eth')!, '3000', 42161
    );
    const html = renderToStaticMarkup(
      <RouteSelector
        routes={alternatives}
        selectedRouteId={alternatives[0].id}
        outputSymbol="ETH"
        onSelectRoute={() => {}}
      />
    );

    const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 18 });
    for (const output of outputs.slice(0, 2)) {
      expect(html).toContain(`>${format.format(output as Intl.StringNumericLiteral)} ETH<`);
    }
    expect(html).toContain(`>${format.format(1.234568)} ETH<`);
  });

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

    expect(html.match(/>Out</g)).toHaveLength(2);
    expect(html).toContain(`>${display} ETH<`);
  });
});

it('compares the required inputs when all routes deliver the same output', () => {
  const inputs = ['1.00000001', '1.00000002'];
  const alternatives = discoverMultiHopRoutes(
    inputs.map(inputAmount => ({ inputAmount, outputAmount: '10' })),
    getToken('eth')!, getToken('usdt')!, '10', 42161, { tradeType: 'exactOut' }
  );
  const html = renderToStaticMarkup(
    <RouteSelector
      routes={alternatives}
      selectedRouteId={alternatives[0].id}
      tradeType="exactOut"
      outputSymbol="USDT"
      onSelectRoute={() => {}}
    />
  );

  // One desktop heading and a mobile label on each route.
  expect(html.match(/>In</g)).toHaveLength(3);
  for (const input of inputs) {
    const display = Number(input).toLocaleString(undefined, { maximumFractionDigits: 8 });
    expect(html).toContain(`>${display} ETH<`);
  }
  expect(html).not.toContain('>10 USDT<');
});
