# Hunger Games AI

A fan-made simulator: set up an arena and its tributes, and watch the games play out. The rules engine decides every
outcome, and a language model only writes the story. Not affiliated with the rights holders of The Hunger Games.

## Run it locally

You need Node.js 26 (the exact version is in `.node-version`) and a Supabase project.

```bash
npm ci
cp .env.example .env.local   # then fill in the values
npm run dev
```

Apply the files in `supabase/migrations/` to your Supabase project in order.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

The same checks run on every pull request, see `.github/workflows/ci.yml`.

## Documentation

- [`docs/`](docs/README.md): architecture, database, simulation engine
- [`AGENTS.md`](AGENTS.md): working rules for AI agents and contributors
- [`SECURITY.md`](SECURITY.md): how to report a vulnerability
