# Go-Cinch PC Admin Layout

Generate PC admin frontends integrated with `chi-auth-layout` using Scaffold.
The repository follows the backend layout: `scaffold.yml` defines generation
parameters, `{{ .Project }}/<ui>` contains each UI template, and the Makefile
provides generation and validation commands.

The default UI is **`vben-antd-vue3`**: Vben Admin, Vue 3, and Ant Design Vue 4.
The additional **`tail-react`** option uses TailAdmin, React 19, Vite, and
Tailwind CSS 4. **`art-eleplus-vue3`** uses Art Design Pro, Vue 3, and
Element Plus. **`shadcn-react`** uses Next.js 16, React 19, and shadcn/ui.
`vben`, `tail`, `art`, and `shadcn` are aliases for those options.

## Generate a Project

Requires Scaffold (validated with 0.13.1). Installing and running a generated
project requires Node.js `^22.18.0 || ^24.12.0` and pnpm `11.16.0`, matching the
source project.

```bash
git clone https://github.com/go-cinch/pc-admin-fe-layout.git
cd pc-admin-fe-layout
make full PROJECT=my-admin
# Equivalent explicit UI selection with a custom output directory
make full PROJECT=my-admin UI=vben-antd-vue3 OUTPUT_DIR=/path/to/projects
# Generate the React option (pnpm lockfile retained)
make full PROJECT=my-admin UI=tail-react OUTPUT_DIR=/path/to/projects
# Generate the Art Design Pro option (pnpm lockfile retained)
make full PROJECT=my-admin UI=art-eleplus-vue3 OUTPUT_DIR=/path/to/projects
# Generate the shadcn/ui option (pnpm lockfile retained)
make full PROJECT=my-admin UI=shadcn-react OUTPUT_DIR=/path/to/projects
# Supported alias
make full PROJECT=my-admin UI=vben
# Override production API URLs
make full PROJECT=my-admin \
  VITE_GLOB_API_URL=https://api.example.com \
  VITE_GLOB_AUTH_API_URL=https://auth.example.com
```

Web frontends default to port `3000` and use `http://127.0.0.1:8080`
as the development Auth upstream. Use `HTTP_PORT` with `make full` or
`make local` to select a different port. Direct Scaffold commands accept
`http_port=<port>`. Set `AUTH_PROXY_TARGET` in the shell or the generated
development environment to point to another Auth service. `make local`
preserves existing ignored development settings across regeneration.

## Vben login illustration

Set `USE_VBEN_LOGIN_ILLUSTRATION=true` to generate the original Vben login
illustration. After a successful login, navigation continues without waiting for
a docking animation. The default is `false`, which generates the ship scene.

```bash
make full PROJECT=my-admin UI=vben USE_VBEN_LOGIN_ILLUSTRATION=true
make local DEMO=vben-antd-vue3 USE_VBEN_LOGIN_ILLUSTRATION=true
```

Direct Scaffold commands accept `use_vben_login_illustration=true`.

For the ship scene, `LOGIN_ANIMATION_DURATION_MS` controls the time budget for
the sailing animation after a successful login. The default is `2000`
milliseconds. Set it to `0` to keep the ship scene static and continue
immediately, or use a positive integer such as `500` for a shorter animation.

```bash
make full PROJECT=e2e-admin UI=vben LOGIN_ANIMATION_DURATION_MS=0
make local DEMO=vben-antd-vue3 LOGIN_ANIMATION_DURATION_MS=0
```

Direct Scaffold commands accept `login_animation_duration_ms=0`. Build and deploy
the generated frontend at the URL used by the E2E suite.

## Vben Branding

Use one brand name for both this Vben generator and `chi-auth-layout`:

```bash
make full PROJECT=project-admin UI=vben BRAND_NAME="this is my project"
# Generate the title "Go Cinch Admin"
make full PROJECT=my-admin UI=vben HIDE_UI_SUFFIX=true
# Optional: copy a local logo and use your actual GitHub repository URL
make full PROJECT=acme-admin UI=vben BRAND_NAME=acme \
  LOGO_PATH="/absolute/path/my logo.png" \
  GITHUB_URL=https://github.com/acme/admin
```

| Make variable | Scaffold argument | Default |
| --- | --- | --- |
| `BRAND_NAME` | `brand_name` | `go cinch` |
| `HIDE_UI_SUFFIX` | `hide_ui_suffix` | `false` (show `by <UI>`) |
| `GITHUB_URL` | `github_url` | `https://github.com/<brand-slug>/demos` |
| `LOGO_PATH` | `logo_path` | Bundled `logo.png` (theme-tinted) |
| `EMAIL_LOGO_URL` | `email_logo_url` | `https://vben-antd-vue3-admin.<brand-slug>.top/logo.png` (allowed in mail-template preview) |

`HIDE_UI_SUFFIX=true` generates `<Brand> Admin` for the browser title, loading
screen, and wide login header. The narrower login headers use `<Brand> Admin`
and `<Brand>`. Direct Scaffold commands accept `hide_ui_suffix=true`. Additional UI templates
can read `.Computed.hide_ui_suffix` when rendering their own title suffix.

`this is my project` becomes `This Is My Project` in titles and login copy,
`this is my project` in lowercase copy, and `this-is-my-project` in asset names,
copyright names, and identifiers. `acme` becomes `Acme` / `acme` / `acme`.
Names must start with an English letter and contain only English letters, digits,
spaces, hyphens, or underscores; surrounding spaces and repeated separators are
normalized. Project/package names remain controlled by `PROJECT`.

This covers all three responsive login titles, HTML metadata, bundled locales,
copyright, about/dashboard text, browser draft keys, logo references, and default
test snapshots. GitHub links share `GITHUB_URL`; upstream Vben dependency metadata
and licenses retain their attribution. Generated GitHub links are naming defaults;
the generator does not create a repository.

Legacy browser-storage migrations still recognize historical `cinch-*` keys
so upgrades can recover existing data.

`LOGO_PATH` must be an absolute path to a readable, non-empty SVG, PNG, JPG, JPEG,
WebP, GIF, or ICO file. The post-generation hook copies its original bytes to
`logo.<ext>` (removing the bundled `logo.png` for other formats); a single
supplied image is used for both themes and the favicon without recoloring.
Supplying an ICO also replaces `/favicon.ico`. Other formats use the linked
brand favicon and omit the bundled ICO.
The original absolute path is not stored in the generated application. Direct
Scaffold generation must use `--run-hooks=always` for copying and flattening.

All UI templates default `VITE_GLOB_API_URL` and `VITE_GLOB_AUTH_API_URL` to
`/api/auth`. Explicit Scaffold or Make values override these defaults.
For Vben, route `/api/auth` to Auth on the frontend's origin for every brand.
Branding and local-logo customization currently apply to Vben only.

`make local` preserves an existing Vben `.env`, including its title; use `make full`
for a new branded project, or update an existing local `.env` deliberately. Auth's
existing database dictionaries also require a separate update; changing generation
parameters does not rewrite live data.

Run `make test-branding` for real generation tests of names, links, copied SVG/PNG
assets, invalid inputs, and old-brand residue. It does not modify local demos.
