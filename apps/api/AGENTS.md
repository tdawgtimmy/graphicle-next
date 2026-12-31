# API

# Types cross the Python/TypeScript boundary by generation

**Pydantic models in `apps/api/src/graphicle_api/models/` are the source of truth for every shared type.**
Do not hand-write a TypeScript interface that mirrors an API response, because it will drift.

The chain is Pydantic model → FastAPI OpenAPI schema → `openapi-typescript` → `libs/shared-types/src/api.d.ts` → imported by `apps/web`.
Nx wires it up, so `nx run @graphicle/shared-types:build` regenerates and `typecheck`/`build` pull it in automatically.

`api.d.ts` is **generated but committed**, so the web app builds without a Python toolchain (the web Dockerfile relies on this).
After changing an API model, regenerate and commit the result.
`nx run @graphicle/shared-types:check-current` fails if it is stale.

FastAPI is configured with `generate_unique_id_function`, so operation ids are clean (`operations["health"]`, not `health_health_get`).
Keep route handler names meaningful, because they become the public TypeScript names.

# The LLM never writes SQL

`agents/query.py` outputs a `GraphQuery` (a Pydantic model).
`services/compile.py` turns that into SQL.
Preserve this boundary: it keeps the query path injection-free, testable without an LLM, and portable to a different datastore.

When adding a filter operator or sortable field, add it to `GraphQuery` and the compiler, and cover it in `tests/test_compile.py`.
That test asserts on emitted SQL and needs neither a database nor an API key.

The provider is a settings string (`LLM_MODEL=anthropic:claude-opus-5`) via Pydantic AI, so do not import a vendor SDK directly in route or service code.

# Graph data

Node columns are deliberately domain-neutral.
Domain fields live in the `attributes` JSONB document.
In a query, a bare field name and its explicit path resolve identically (`profession` == `attributes.profession`), so promoting a hot attribute to a real column later does not change what an existing query means.

Topology (`degree`, `betweenness`, `pagerank`, `community_id`) is precomputed into `node_metrics` by igraph and joined at query time.
That lets a single statement mix attribute filters with structural sorts.
Recompute after changing graph data.
