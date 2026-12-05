# Deployment

The starter deploys to Vercel out of the box, or anywhere Docker runs. `next.config.ts` sets `output: 'standalone'`, so production builds are optimized for self-hosting.

## Vercel (Recommended)

1. Connect the repository to Vercel
2. Add environment variables in the dashboard
3. Deploy

For other platforms, see the [Next.js deployment docs](https://nextjs.org/docs/app/getting-started/deploying).

## Environment Variables for Production

Ensure these are set in your deployment platform (see `env.example.txt`):

- `AUTH_PROXY_TARGET` — Go Cinch auth backend URL used by the Next.js `/api/auth` rewrite
- `NEXT_PUBLIC_APP_URL` — Public URL used for metadata and deployment links
- `NEXT_PUBLIC_AUTH_API_URL` — Optional client-side auth API base (defaults to `/api/auth`)
- `BUILD_STANDALONE=true` — Enables standalone Next.js output for containerized deployments

## Docker

A production-ready `Dockerfile` (Node.js + pnpm) is included. `BUILD_STANDALONE=true` is already set inside the builder stage.

Build the image:

```bash
docker build -t shadcn-dashboard .
```

Run the container:

```bash
docker run -d -p 3000:3000 \
  -e AUTH_PROXY_TARGET=http://host.docker.internal:8080 \
  -e NEXT_PUBLIC_APP_URL=http://localhost:3000 \
  --restart unless-stopped \
  --name shadcn-dashboard \
  shadcn-dashboard
```
