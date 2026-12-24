/**
 * Compares the installed versions with the security advisories that maintainers publish on GitHub. `npm audit` can
 * miss these for weeks, because it only knows the advisories that GitHub has added to its own database.
 *
 * Run: npx tsx scripts/check-advisories.ts
 * Optional: GITHUB_TOKEN raises the limit of 60 requests per hour.
 */

import { readFileSync } from "node:fs";
import { z } from "zod";
import { isAffected } from "./lib/advisory-ranges";

/** Packages that handle requests or data of players, by the repository that publishes their advisories. */
const REPOSITORIES = [
  "vercel/next.js",
  "facebook/react",
  "amannn/next-intl",
  "formatjs/formatjs",
  "supabase/supabase-js",
  "supabase/ssr",
  "vercel/ai",
  "OpenRouterTeam/ai-sdk-provider",
  "colinhacks/zod",
];

/** Advisories that do not affect this app, each with the reason. Remove an entry when its package is updated. */
const NOT_AFFECTED: Record<string, string> = {
  "GHSA-g77x-44xx-532m": "fixed in Next.js 14.2.7, but the advisory lists old versions as \"13.x\"",
  "GHSA-j99w-3q5v-q2cw": "needs localized pathnames, which src/i18n/routing.ts does not define",
  "GHSA-j58q-rphr-6j2w": "needs localized pathnames, which src/i18n/routing.ts does not define",
  "GHSA-c642-j4jg-pf7h": "needs localized pathnames, which src/i18n/routing.ts does not define",
};

const advisoriesSchema = z.array(
  z.object({
    ghsa_id: z.string(),
    html_url: z.url(),
    severity: z.string().nullable(),
    summary: z.string(),
    vulnerabilities: z.array(
      z.object({
        package: z.object({ ecosystem: z.string(), name: z.string().nullable() }),
        vulnerable_version_range: z.string().nullable(),
        patched_versions: z.string().nullable(),
      })
    ),
  })
);

const lockfileSchema = z.object({ packages: z.record(z.string(), z.object({ version: z.string().optional() })) });

function getInstalledVersions(): Map<string, Set<string>> {
  const { packages } = lockfileSchema.parse(JSON.parse(readFileSync("package-lock.json", "utf8")));
  const versions = new Map<string, Set<string>>();
  for (const [path, { version }] of Object.entries(packages)) {
    const name = path.split("node_modules/").at(-1);
    if (name && version) versions.set(name, (versions.get(name) ?? new Set()).add(version));
  }
  return versions;
}

async function loadAdvisories(repository: string) {
  const token = process.env.GITHUB_TOKEN;
  const response = await fetch(
    `https://api.github.com/repos/${repository}/security-advisories?state=published&per_page=100`,
    {
      headers: { Accept: "application/vnd.github+json", ...(token && { Authorization: `Bearer ${token}` }) },
      signal: AbortSignal.timeout(20_000),
    }
  );
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${repository}`);
  return advisoriesSchema.parse(await response.json());
}

async function main() {
  const installed = getInstalledVersions();
  let found = 0;

  for (const [index, advisories] of (await Promise.all(REPOSITORIES.map(loadAdvisories))).entries()) {
    console.log(`${REPOSITORIES[index]}: ${advisories.length} advisories checked`);
    for (const { ghsa_id, html_url, severity, summary, vulnerabilities } of advisories) {
      for (const { package: affected, vulnerable_version_range: range, patched_versions } of vulnerabilities) {
        if (affected.ecosystem !== "npm" || !affected.name) continue;
        const versions = [...(installed.get(affected.name) ?? [])].filter((version) =>
          isAffected(version, range ?? "", patched_versions)
        );
        if (versions.length === 0) continue;

        const label = `${affected.name}@${versions.join(", ")} (${severity}): ${summary}`;
        if (NOT_AFFECTED[ghsa_id]) {
          console.log(`  accepted ${ghsa_id} ${label}. Reason: ${NOT_AFFECTED[ghsa_id]}`);
          continue;
        }
        found++;
        console.error(`  FOUND ${ghsa_id} ${label}. Fixed in ${patched_versions ?? "no version yet"}. ${html_url}`);
      }
    }
  }

  if (found > 0) {
    console.error(`${found} advisories affect the installed versions.`);
    process.exitCode = 1;
  }
}

void main();
