export function parseRupees(input: string): bigint {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(input))
    throw Error("Invalid INR amount");
  const [whole, fraction = ""] = input.split(".");
  const amount = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (amount === 0n) throw Error("Expected a positive amount");
  return amount;
}
export const moneyJSON = (paise: bigint | null) =>
  paise === null ? null : paise.toString(10);
