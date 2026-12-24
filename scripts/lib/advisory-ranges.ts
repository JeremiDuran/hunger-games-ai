/** Some advisories write "16.3.?" for a version that was not known yet. The question mark counts as the highest number. */
function compareVersions(a: string, b: string): number {
  const [left, right] = [a, b].map((version) =>
    version
      .split("-")[0]
      .split(".")
      .map((part) => (part === "?" ? Infinity : Number(part)))
  );
  for (let i = 0; i < 3; i++) {
    const [x, y] = [left[i] ?? 0, right[i] ?? 0];
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

/**
 * Tells whether an advisory affects a version. Understands ranges such as ">= 16.0.0, <= 16.5.1", and counts anything
 * else as affected. Some ranges have only a lower limit, or one for each release line (">=15, >=16"), because the fixed
 * versions are named separately.
 */
export function isAffected(version: string, range: string, patchedVersions: string | null): boolean {
  const limits = range.split(/,\s*|\s+(?=[<>=])/).map((part) => {
    const match = /^(<=|>=|<|>|=)?\s*v?(\d+(?:\.(?:\d+|\?))*(?:-[\w.]+)?)$/.exec(part.trim());
    if (!match) return { isLower: false, isWithin: true };
    const [, operator = "=", limit] = match;
    const difference = compareVersions(version, limit);
    return {
      isLower: operator.startsWith(">"),
      isWithin: difference === 0 ? operator.includes("=") : operator.startsWith(difference < 0 ? "<" : ">"),
    };
  });
  if (limits.some((limit) => !limit.isLower)) return limits.every((limit) => limit.isWithin);

  // Only a version at or above every fixed version is surely fixed: 15.2.0 is above 15.1.11, but was fixed in 15.2.8.
  const patched = patchedVersions?.match(/\d+(?:\.(?:\d+|\?))+(?:-[\w.]+)?/g) ?? [];
  const isFixed = patched.length > 0 && patched.every((fixed) => compareVersions(version, fixed) >= 0);
  return limits.some((limit) => limit.isWithin) && !isFixed;
}
