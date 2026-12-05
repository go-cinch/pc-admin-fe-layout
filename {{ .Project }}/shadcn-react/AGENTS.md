# AGENTS.md - AI Coding Agent Reference

Project-specific conventions for the Go Cinch `shadcn-react` admin frontend.

## Stack

- **Framework**: Next.js 16 (App Router) + React 19 + TypeScript (strict mode)
- **Styling & UI**: Tailwind CSS v4 (`@tailwindcss/postcss`) + shadcn/ui + Base UI primitives
- **State & Forms**: Zustand 5, TanStack Query 5, TanStack Table 8, TanStack Form + Zod, Nuqs
- **Charts**: Recharts
- **Package Manager**: `pnpm@11.16.0` (Node.js `^22.18.0 || ^24.12.0`)
- **Containerization**: Multi-stage Node.js + pnpm standalone `Dockerfile`

## Commands

```bash
pnpm install --frozen-lockfile
pnpm run dev
pnpm run typecheck
pnpm run lint
pnpm test
pnpm run build
```

## Architecture Notes

- Browser API requests target `/api/auth` (`NEXT_PUBLIC_AUTH_API_URL`) and are rewritten in `next.config.ts` to `AUTH_PROXY_TARGET` (default `http://127.0.0.1:8080`).
- Credential encryption uses the shared native Web Crypto JWE module at `src/features/auth/jwe.ts` (`RSA-OAEP-256` + `A256GCM`).
- Main routes live under `src/app/{auth,dashboard,system,audit,msg,profile,forbidden}` with domain modules under `src/features/{admin,audit,auth,developer,i18n,mail-template,messages,overview,permissions,preferences,profile,system}`.
