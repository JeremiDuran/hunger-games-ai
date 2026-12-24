---
name: software-testing
description: >-
  Use this skill when implementing new features, after a code-review flagged
  issues, or when the user asks to "add tests", "test this", "verify this
  works", or "is this tested". It smartly assesses whether tests are necessary
  given the context, applies modern testing practices (unit, integration,
  contract, live-DB scripts) with Vitest, and enforces a hard 5-iteration
  circuit breaker to stop test loops.
---

# Software Testing: Quality Gate Skill

Assess, write, and run tests with purpose. Not every line needs a test.
Not every test that fails needs another iteration. Be precise, be fast, stop early.

---

## Step 0: Check Existing Coverage

Look for an existing test next to the code (`__tests__/` siblings, `*.test.ts`) and extend it rather than creating a parallel file. Use `git log` on the test file if you need history.

---

## Step 1: Context Assessment — Should We Test This?

> **This is the most important step.** Writing unnecessary tests is slop.
> Not every function needs a unit test. Use judgment.

### Ask these questions first:

| Question | If YES → | If NO → |
|---|---|---|
| Is this pure logic (transforms data, has no side effects)? | Unit test it | Integration or skip |
| Is this a critical user flow (auth, payment, game state)? | Integration + E2E | Unit may suffice |
| Is this a UI component with branching render logic? | Component test | Visual check only |
| Is this a route handler / API endpoint? | Integration test | — |
| Is this glue code (wires A to B, no logic of its own)? | Skip — test A and B | — |
| Is this an LLM narrative call? | Mock the model, test the wrapper | — |
| Does this code have existing, passing tests? | Add to them | — |
| Is this a one-line utility (getter, formatter)? | Only if shared widely | Skip |

### Necessity Verdict

After the questions above, assign one of three verdicts before proceeding:

- **🟢 TEST** — Clear value, proceed to Step 2.
- **🟡 OPTIONAL** — Low-risk code, test only if the user insists or time permits.
- **🔴 SKIP** — Glue code, trivial passthrough, or already covered. Document reason in the test log.

> If the verdict is 🔴 SKIP, say why in your report and stop here. Do not write tests for the sake of coverage metrics.

---

## Step 2: Choose the Right Test Type

Use the **narrowest, fastest test** that gives you confidence. Do not default to E2E for everything.

### Test Pyramid — Project-Specific Guidance

```
          ┌─────────┐
          │   E2E   │  ← Not set up yet (no Playwright). Live-DB scripts in scripts/test-*.ts
          │  (few)  │     e.g. signup → create game → tribute dies
          ├─────────┤
          │  Integ  │  ← Vitest: API routes, DB calls, multi-module flows
          │ (some)  │     e.g. POST /api/game/events + DB side effect
          ├─────────┤
          │  Unit   │  ← Vitest: pure functions, state machines, parsers
          │ (most)  │     e.g. selectTributeForEvent(), parseEventTemplate()
          └─────────┘
```

| Layer | Tool | When to use |
|---|---|---|
| **Unit** | Vitest | Pure logic, utilities, state transitions |
| **Integration** | Vitest + Supabase test client | API route handlers, DB queries, multi-module flows |
| **Component** | Vitest + React Testing Library *(not installed — propose before adding)* | UI components with conditional rendering or state |
| **Live DB / E2E script** | `tsx scripts/test-*.ts` against Supabase DEV | Full simulation runs, DB invariants, live OpenRouter narrative |
| **Contract** | Zod schema assertions | AI SDK responses, external API shapes |

### Rule: No E2E for Unit-Level Problems

If you can test something with a unit test, do not write an E2E for it. E2E tests are slow, flaky, and expensive to maintain.

---

## Step 3: Write the Tests

### Universal Rules (applies to all test types)

- **Arrange / Act / Assert** — every test follows this structure. No exceptions.
- **One assertion per test** (or one logical concept). If you need 10 `expect()`s, split the test.
- **Name tests as sentences**: `it('returns null when tribute is already dead')` not `it('works')`.
- **No `any` in test files** — same TypeScript discipline as production code.
- **Mock at the boundary**, not deep inside. Mock Supabase, not internal helpers.
- **Never hardcode environment secrets** in tests. Use `.env.test` or test helpers.
- **Do not test implementation details** — test observable behavior and outputs.

### Project-Specific Patterns

Copy the shape of an existing test instead of inventing one:

| Kind | Reference test |
|---|---|
| Pure engine logic / deterministic PRNG | `src/lib/engine/__tests__/biometrics.test.ts`, `prng.test.ts` |
| Multi-phase engine integration | `src/lib/engine/__tests__/betrayal-lifecycle.test.ts` |
| Zod schema contracts & serializers | `src/lib/schemas/__tests__/setup.test.ts` |
| Route handler with mocked Supabase | `src/app/api/game/[id]/phase/__tests__/route.test.ts` |
| AI wrapper with mocked model | `src/lib/__tests__/ai.test.ts` |
| Pure logic of a script | `scripts/lib/__tests__/advisory-ranges.test.ts` |
| Proxy / auth session | `src/__tests__/proxy.test.ts`, `src/lib/supabase/__tests__/session.test.ts` |

Engine tests always seed the PRNG (`createPRNG(seed)`) so results are reproducible; never use `Math.random()` in tests.

#### Live DB Scripts (`scripts/test-*.ts`)
Follow the **Zero Database Residue** protocol and canonical benchmark match in [`AGENTS.md`](../../../AGENTS.md) §5. In addition, assert these invariants after each run:
- Living + Dead = total roster; every dead tribute has a placement and `death_phase_id`; survivors have `placement === null`.
- Looted/consumed items are reflected in tribute inventories.
- `phase_order` is sequential with no gaps.

### LLM / AI Calls: Mocking vs Live Scripts

- **Vitest Unit/Integration Tests (`__tests__/*.test.ts`)**: Always mock AI SDK models.
- **Standalone Verification Scripts (`scripts/test-openrouter-narrative.ts`, `scripts/test-*.ts`)**: Use live OpenRouter to verify prompt formatting and sensory narrative generation.

---

## Step 4: Run and Iterate — The Circuit Breaker

### Iteration Discipline

Run the tests. If they fail, fix and re-run. But you **must stop at iteration 5**.

```
Iteration 1 → Fail → Fix → Continue
Iteration 2 → Fail → Fix → Continue
Iteration 3 → Fail → Fix → Continue
Iteration 4 → Fail → Fix → Continue
Iteration 5 → Fail → 🛑 CIRCUIT BREAK
```

### 🛑 Circuit Break Protocol

If you have not achieved passing tests by the 5th iteration:

1. **Stop all further test changes immediately.**
2. **Report the state clearly** to the user:
   - What the test is trying to verify
   - What it is actually producing
   - What you tried across each iteration
3. **Do not guess further** — the root cause likely requires human input (design clarification, environment issue, wrong mock, flawed assumption).
4. **Suggest one of**:
   - Re-scoping the test to a simpler assertion
   - Switching test type (e.g., integration → unit)
   - Asking if the underlying code is correct before testing it

> Tests that loop endlessly are a signal — the code or the assumption is wrong, not just the test.

### Signs of a Looping Test (Trigger Circuit Break Early)

- You are modifying mocks without understanding why they are wrong
- Each fix causes a different test to break
- The error message changes but the test still fails
- You are testing an implementation detail that keeps changing
- You have passed iteration 3 and have no clear root cause hypothesis

---

## Step 5: Report Results

After tests pass (or circuit break), report using this format:

```
## Test Session: <target file or feature>
**Status: ✅ Passed | 🛑 Circuit Break | 🟡 Optional / Skipped**
**Iterations Used: X / 5**
**Tests Written: N (unit: X, integration: Y, E2E: Z)**

### Coverage Summary
- What is now covered
- What is intentionally NOT covered (and why)

### Skipped / Out of Scope
- <anything deferred and why>

### Recommended Follow-ups
- <future test work if any>
```

---

## Reference: Testing Anti-Patterns to Avoid

| Anti-Pattern | Why it is slop |
|---|---|
| Testing implementation details | Breaks on every refactor, adds no real safety |
| `expect(true).toBe(true)` | Tautological — always passes, never catches bugs |
| Mocking what you are testing | You are testing the mock, not the code |
| 100% coverage as a goal | Coverage != correctness; chasing it creates noise |
| `any` in test files | Same as in production code — breaks type safety |
| `console.log` debug left in tests | Pollutes CI output |
| Calling real APIs in unit tests | Slow, flaky, and costs money |
| One giant test file per feature | Hard to maintain; co-locate tests near source |
| Testing after-the-fact when code is already wrong | Fix the code first, then write the test |
| More than 5 iterations without a plan change | Loop detected — circuit break, reassess |

---

## Related Skills

- `no-slop` — tests follow the same TypeScript rules as production code.
- For reviewing code before/after a refactor, use the built-in `/code-review`; add regression tests here before refactoring anything it flags as high severity.
