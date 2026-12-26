export function formatTokenAmount(value: number, largeAmountDigits = 2): string {
  if (value > 0 && value < 0.0001) {
    return value.toLocaleString(undefined, { maximumSignificantDigits: 4 });
  }

  if (value >= 1000) {
    return value.toLocaleString(undefined, { maximumFractionDigits: largeAmountDigits });
  }

  return value.toLocaleString(undefined, {
    minimumFractionDigits: value < 1 ? 2 : 0,
    maximumFractionDigits: 4,
  });
}
