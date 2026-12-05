#!/usr/bin/env python3
"""Exercise every Scaffold UI's real flattened output and binary assets."""
import json
import os
import re
import shutil
from pathlib import Path
import subprocess
import tempfile

LAYOUT = Path(__file__).resolve().parents[1]
VBEN_TEMPLATE = LAYOUT / '{{ .Project }}' / 'vben-antd-vue3'
TAIL_TEMPLATE = LAYOUT / '{{ .Project }}' / 'tail-react'
ART_TEMPLATE = LAYOUT / '{{ .Project }}' / 'art-eleplus-vue3'
SHADCN_TEMPLATE = LAYOUT / '{{ .Project }}' / 'shadcn-react'
SCAFFOLD = os.environ.get('SCAFFOLD', 'scaffold')
DEFAULT_PRODUCTION_API_URL = '/api/auth'
DEFAULT_DEV_AUTH_URL = 'http://127.0.0.1:8080'
ARTIFACT_NAMES = {
    '.cache', '.git', '.next', '.nitro', '.output', '.pnpm-store', '.stylelintcache',
    '.turbo', '.vite', '.yarn', '__pycache__', 'coverage', 'dist', 'dist.zip',
    'build', 'node_modules', 'out',
}


def run(args, success=True):
    result = subprocess.run(args, cwd=LAYOUT, text=True, capture_output=True)
    if (result.returncode == 0) != success:
        raise AssertionError(f'{args}\n{result.stdout}\n{result.stderr}')
    return result


SHARED_JWE = LAYOUT / 'shared' / 'jwe.ts'


def assert_shared_jwe(project, relative_path):
    jwe = project / relative_path
    assert jwe.is_file() and not jwe.is_symlink(), jwe
    text = jwe.read_text()
    assert 'RSA-OAEP-256' in text and 'A256GCM' in text
    assert jwe.read_bytes() == SHARED_JWE.read_bytes(), jwe


def assert_shared_agents(project):
    agents = (project / 'AGENTS.md').read_text()
    prefix = '<!-- BEGIN SHARED FRONTEND RULES -->\n\n' + (LAYOUT / 'AGENTS.md').read_text() + '\n<!-- END SHARED FRONTEND RULES -->\n'
    assert agents.startswith(prefix), 'generated shared rules differ from root AGENTS.md'
    assert not (project / '.shared-agents.md').exists()
    return prefix


def assert_artifacts_excluded(project):
    assert_shared_agents(project)
    for path in project.rglob('*'):
        assert path.name not in ARTIFACT_NAMES | {'.DS_Store'}
        assert not path.name.endswith(('.log', '.local'))


def assert_template_integrity(template, project, *, excluded=()):
    for source in template.rglob('*'):
        if not source.is_file():
            continue
        relative = source.relative_to(template)
        if any(part in ARTIFACT_NAMES for part in relative.parts):
            continue
        if relative.name == '.DS_Store' or relative.name.endswith(('.log', '.local')):
            continue
        output = project / str(relative).replace('{{ (fromJSON .Computed.brand).slug }}', 'go-cinch')
        if any(relative.is_relative_to(path) for path in excluded):
            assert not output.exists(), relative
            continue
        data = source.read_bytes()
        # Scaffold intentionally drops truly empty source files.
        if not data:
            continue
        assert output.is_file(), relative
        if relative == Path('AGENTS.md'):
            assert output.read_text() == assert_shared_agents(project) + '\n' + source.read_text()
        elif b'[[scaffold' not in data:
            assert output.read_bytes() == data, relative
        else:
            assert b'[[scaffold' not in output.read_bytes(), relative


def validate_vben(project_root, production_api_url='/api/auth',
                  production_auth_api_url='/api/auth', *, login_animation_duration_ms=2000,
                  http_port=3000, use_vben_login_illustration=False):
    project = project_root
    assert not (project / 'vben-antd-vue3').exists()
    assert not (project / 'vben').exists()
    assert not (project / 'other-ui').exists()
    assert (project / 'LICENSE_VBEN').is_file()
    package = json.loads((project / 'package.json').read_text())
    assert package['name'] == project_root.name
    assert sorted(p.name for p in (project / 'apps').iterdir()) == ['web-antd']
    assert not any((project / x).exists() for x in ['node_modules', '.git', 'docs', 'playground'])
    assert_artifacts_excluded(project)
    auth_layout = (project / 'apps/web-antd/src/layouts/auth.vue').read_text()
    excluded = ()
    if use_vben_login_illustration:
        assert 'AuthJourney' not in auth_layout
        assert 'illustration-full-bleed' not in auth_layout
        assert '#illustration' not in auth_layout
        assert 'loginAnimationDurationMs' not in auth_layout
        assert '<AuthPageLayout' in auth_layout
        excluded = (
            'apps/web-antd/public/images/auth-journey',
            'apps/web-antd/src/layouts/auth-journey.vue',
            'apps/web-antd/src/layouts/auth-journey.test.ts',
        )
    else:
        assert '<AuthJourney' in auth_layout
        assert 'illustration-full-bleed' in auth_layout
        assert re.search(rf"Number\(\s*'{login_animation_duration_ms}',?\s*\)", auth_layout)
    env = (project / 'apps/web-antd/.env').read_text()
    assert f'VITE_APP_NAMESPACE={project_root.name}\n' in env
    key = env.split('VITE_APP_STORE_SECURE_KEY=')[1].splitlines()[0]
    assert len(key) == 32 and key.isalnum()
    manifests = [project / 'package.json', *project.glob('**/package.json')]
    names = {json.loads(p.read_text())['name'] for p in manifests}
    for manifest in manifests:
        data = json.loads(manifest.read_text())
        for group in ['dependencies', 'devDependencies', 'optionalDependencies']:
            for name, version in data.get(group, {}).items():
                if version.startswith('workspace:'):
                    assert name in names, (manifest, name)
    for mode in ['development', 'production', 'analyze']:
        content = (project / f'apps/web-antd/.env.{mode}').read_text()
        api_url = production_api_url if mode == 'production' else '/api/auth'
        auth_api_url = production_auth_api_url if mode == 'production' else '/api/auth'
        assert f'VITE_GLOB_API_URL={api_url}\n' in content
        assert f'VITE_GLOB_AUTH_API_URL={auth_api_url}\n' in content
        if mode == 'development':
            assert f'VITE_PORT={http_port}\n' in content
            assert f'AUTH_PROXY_TARGET={DEFAULT_DEV_AUTH_URL}\n' in content
    for path in project.rglob('*'):
        is_text = path.suffix in {'.env', '.md', '.ts', '.vue'} or '.env.' in path.name
        if path.is_file() and is_text:
            content = path.read_text().lower().replace('oauth2', '')
            assert 'auth2' not in content, path
    request = (project / 'apps/web-antd/src/api/request.ts').read_text()
    assert "|| '/api/auth'" in request
    assert "VITE_GLOB_ORDER_API_URL || '/api/order'" in request
    assert 'export function createServiceRequestClient' in request
    assert_shared_jwe(project, 'apps/web-antd/src/api/core/jwe.ts')
    agents = (project / 'AGENTS.md').read_text()
    assert agents.split('## ', 1)[1].startswith('1. Route API requests through a client for each service')
    assert "authRequestClient.get('/info')" in agents
    assert "orderRequestClient.get('/list')" in agents
    assert re.search(r"\.get(?:<[^>]+>)?\('/info'[,)]", (project / 'apps/web-antd/src/api/core/user.ts').read_text())
    config = (project / 'apps/web-antd/vite.config.ts').read_text()
    assert 'AUTH_PROXY_TARGET' in config and 'http://127.0.0.1' not in config
    assert 'preview-local.go-cinch.top' in config
    assert 'nitroMock: false' in config
    assert_template_integrity(VBEN_TEMPLATE, project, excluded=excluded)
    return key


def validate_tail(project, production_api_url=DEFAULT_PRODUCTION_API_URL,
                  production_auth_api_url=DEFAULT_PRODUCTION_API_URL):
    assert not (project / 'tail-react').exists()
    assert not (project / 'vben-antd-vue3').exists()
    assert (project / 'LICENSE_TAIL').is_file()
    assert (project / 'src/App.tsx').is_file()
    assert_shared_jwe(project, 'src/api/jwe.ts')
    assert (project / 'src/pages/System/SystemManagement.tsx').is_file()
    assert not (project / 'apps').exists()
    package = json.loads((project / 'package.json').read_text())
    assert package['name'] == project.name
    assert package['packageManager'] == 'pnpm@11.16.0'
    assert (project / 'pnpm-lock.yaml').is_file()
    assert not (project / 'package-lock.json').exists()
    assert not any((project / x).exists() for x in ['node_modules', '.git', 'dist'])
    assert_artifacts_excluded(project)
    vite = (project / 'vite.config.ts').read_text()
    assert 'AUTH_PROXY_TARGET' in vite and 'VITE_PORT' in vite
    assert 'preview-local.go-cinch.top' in vite
    assert 'VITE_API_PROXY_URL' not in vite
    assert 'http://127.0.0.1' not in vite
    assert 'env.VITE_PORT || "3000"' in vite
    assert f'AUTH_PROXY_TARGET={DEFAULT_DEV_AUTH_URL}\n' in (project / '.env.development').read_text()
    production_env = (project / '.env.production').read_text()
    assert f'VITE_GLOB_API_URL={production_api_url}\n' in production_env
    assert f'VITE_GLOB_AUTH_API_URL={production_auth_api_url}\n' in production_env
    client = (project / 'src/api/client.ts').read_text()
    assert 'VITE_GLOB_AUTH_API_URL' in client and '"/api/auth"' in client
    assert 'VITE_AUTH_API_URL' not in client and '"Accept-Language"' in client
    assert_template_integrity(TAIL_TEMPLATE, project)


def validate_art(project, production_api_url=DEFAULT_PRODUCTION_API_URL,
                 production_auth_api_url=DEFAULT_PRODUCTION_API_URL):
    assert not (project / 'art-eleplus-vue3').exists()
    assert not (project / 'vben-antd-vue3').exists()
    assert (project / 'LICENSE').is_file()
    assert (project / 'src/App.vue').is_file()
    assert (project / 'src/api/auth-service.ts').is_file()
    assert (project / 'src/views/system/components/ManagementPage.vue').is_file()
    assert not (project / 'apps').exists()
    package = json.loads((project / 'package.json').read_text())
    assert package['name'] == project.name
    assert package['packageManager'] == 'pnpm@11.16.0'
    assert (project / 'pnpm-lock.yaml').is_file()
    assert not any((project / x).exists() for x in ['node_modules', '.git', 'dist'])
    assert_artifacts_excluded(project)
    vite = (project / 'vite.config.ts').read_text()
    assert 'AUTH_PROXY_TARGET' in vite and 'VITE_PORT' in vite
    assert 'preview-local.go-cinch.top' in vite
    assert 'VITE_API_PROXY_URL' not in vite
    assert 'http://127.0.0.1' not in vite
    assert 'VITE_PORT = 3000\n' in (project / '.env').read_text()
    assert f'AUTH_PROXY_TARGET = {DEFAULT_DEV_AUTH_URL}\n' in (project / '.env.development').read_text()
    production_env = (project / '.env.production').read_text()
    assert f'VITE_GLOB_API_URL={production_api_url}\n' in production_env
    assert f'VITE_GLOB_AUTH_API_URL={production_auth_api_url}\n' in production_env
    client = (project / 'src/api/auth-service.ts').read_text()
    assert 'VITE_GLOB_AUTH_API_URL' in client and "'/api/auth'" in client
    assert "'Accept-Language'" in client
    assert "from './jwe'" in client
    assert_shared_jwe(project, 'src/api/jwe.ts')
    assert 'VITE_API_URL' not in ''.join(
        path.read_text() for path in project.rglob('*')
        if path.is_file() and path.suffix in {'.ts', '.vue'}
    )
    assert_template_integrity(ART_TEMPLATE, project)


def validate_shadcn(project, production_api_url=DEFAULT_PRODUCTION_API_URL,
                    production_auth_api_url=DEFAULT_PRODUCTION_API_URL):
    assert not (project / 'shadcn-react').exists()
    assert not (project / 'vben-antd-vue3').exists()
    assert (project / 'LICENSE_SHADCN').is_file()
    assert (project / 'src/app/auth/login/page.tsx').is_file()
    assert (project / 'src/app/system/[resource]/page.tsx').is_file()
    assert (project / 'src/features/auth/api.ts').is_file()
    assert (project / 'src/features/system/components/management-page.tsx').is_file()
    assert not (project / 'apps').exists()
    package = json.loads((project / 'package.json').read_text())
    assert package['name'] == project.name
    assert package['packageManager'] == 'pnpm@11.16.0'
    assert package['scripts']['dev'] == 'next dev -p 3000'
    assert package['scripts']['start'] == 'next start -p 3000'
    assert (project / 'pnpm-lock.yaml').is_file()
    assert not (project / 'bun.lock').exists()
    assert not (project / 'package-lock.json').exists()
    assert not any((project / x).exists() for x in ['node_modules', '.git', '.next'])
    assert_artifacts_excluded(project)
    production_env = (project / '.env.production').read_text()
    assert f'VITE_GLOB_API_URL={production_api_url}\n' in production_env
    assert f'VITE_GLOB_AUTH_API_URL={production_auth_api_url}\n' in production_env
    config = (project / 'next.config.ts').read_text()
    assert 'AUTH_PROXY_TARGET' in config and 'VITE_GLOB_AUTH_API_URL' in config
    assert DEFAULT_DEV_AUTH_URL in config
    assert "source: '/api/auth/:path*'" in config
    client = (project / 'src/features/auth/api.ts').read_text()
    assert "API_BASE = process.env.NEXT_PUBLIC_AUTH_API_URL || '/api/auth'" in client
    assert "'Accept-Language'" in client
    assert "from './jwe'" in client
    assert_shared_jwe(project, 'src/features/auth/jwe.ts')
    assert_template_integrity(SHADCN_TEMPLATE, project)


with tempfile.TemporaryDirectory(prefix='pc-admin-layout-test-') as temp:
    output = Path(temp)
    keys = []
    cases = {
        'default-ui': [],
        'explicit-ui': ['ui=vben-antd-vue3', 'use_vben_login_illustration=false'],
        'alias-ui': ['ui=vben'],
        'full-preset': ['--preset=full'],
        'vben-preset': ['--preset=vben'],
        'antd-preset': ['--preset=vben-antd-vue3'],
    }
    for name, options in cases.items():
        run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
             '--run-hooks=always', '--no-prompt', f'Project={name}', *options])
        keys.append(validate_vben(output / name))
        print(f'PASS {name}', flush=True)
    assert len(set(keys)) == len(keys), 'store keys must differ between projects'
    custom_api_url = 'https://api.example.com/main'
    custom_auth_api_url = 'https://api.example.com/auth'
    run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
         '--run-hooks=always', '--no-prompt', 'Project=custom-production-urls', 'login_animation_duration_ms=500',
         f'VITE_GLOB_API_URL={custom_api_url}',
         f'VITE_GLOB_AUTH_API_URL={custom_auth_api_url}'])
    validate_vben(output / 'custom-production-urls', custom_api_url, custom_auth_api_url,
                  login_animation_duration_ms=500)
    print('PASS custom production API URLs', flush=True)
    run(['make', 'full', 'PROJECT=make-ui', 'UI=vben', 'LOGIN_ANIMATION_DURATION_MS=0', 'HTTP_PORT=9190',
         f'OUTPUT_DIR={output}', f'SCAFFOLD={SCAFFOLD}'])
    validate_vben(output / 'make-ui', login_animation_duration_ms=0, http_port=9190)
    run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
         '--run-hooks=always', '--no-prompt', 'Project=native-vben', 'ui=vben',
         'use_vben_login_illustration=true'])
    validate_vben(output / 'native-vben', use_vben_login_illustration=True)
    result = run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}', '--no-prompt',
                  'Project=invalid-vben-illustration', 'use_vben_login_illustration=invalid'],
                 success=False)
    assert 'use_vben_login_illustration' in result.stdout + result.stderr
    assert not (output / 'invalid-vben-illustration').exists()
    for invalid_ms in ['-1', '0.5', 'off', '2147483648']:
        result = run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}', '--no-prompt',
                      'Project=invalid-duration', f'login_animation_duration_ms={invalid_ms}'], success=False)
        assert 'login_animation_duration_ms' in result.stdout + result.stderr
        assert not (output / 'invalid-duration').exists()
    for invalid_port in ['0', '65536']:
        result = run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}', '--no-prompt',
                      'Project=invalid-port', f'http_port={invalid_port}'], success=False)
        assert 'http_port' in result.stdout + result.stderr
        assert not (output / 'invalid-port').exists()
    run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}', '--run-hooks=always',
         '--no-prompt', 'Project=hooks-ui'])
    validate_vben(output / 'hooks-ui')
    tail_cases = {
        'tail-explicit': ['ui=tail-react'],
        'tail-alias': ['ui=tail'],
        'tail-preset': ['--preset=tail-react'],
    }
    for name, options in tail_cases.items():
        run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
             '--run-hooks=always', '--no-prompt', f'Project={name}', *options])
        validate_tail(output / name)
        print(f'PASS {name}', flush=True)
    run(['make', 'full', 'PROJECT=make-tail', 'UI=tail-react',
         f'OUTPUT_DIR={output}', f'SCAFFOLD={SCAFFOLD}'])
    validate_tail(output / 'make-tail')
    run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
         '--run-hooks=always', '--no-prompt', 'Project=tail-production-urls', 'ui=tail-react',
         f'VITE_GLOB_API_URL={custom_api_url}',
         f'VITE_GLOB_AUTH_API_URL={custom_auth_api_url}'])
    validate_tail(output / 'tail-production-urls', custom_api_url, custom_auth_api_url)
    art_cases = {
        'art-explicit': ['ui=art-eleplus-vue3'],
        'art-alias': ['ui=art'],
        'art-preset': ['--preset=art-eleplus-vue3'],
    }
    for name, options in art_cases.items():
        run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
             '--run-hooks=always', '--no-prompt', f'Project={name}', *options])
        validate_art(output / name)
        print(f'PASS {name}', flush=True)
    run(['make', 'full', 'PROJECT=make-art', 'UI=art-eleplus-vue3',
         f'OUTPUT_DIR={output}', f'SCAFFOLD={SCAFFOLD}'])
    validate_art(output / 'make-art')
    run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
         '--run-hooks=always', '--no-prompt', 'Project=art-production-urls',
         'ui=art-eleplus-vue3', f'VITE_GLOB_API_URL={custom_api_url}',
         f'VITE_GLOB_AUTH_API_URL={custom_auth_api_url}'])
    validate_art(output / 'art-production-urls', custom_api_url, custom_auth_api_url)
    shadcn_cases = {
        'shadcn-explicit': ['ui=shadcn-react'],
        'shadcn-alias': ['ui=shadcn'],
        'shadcn-preset': ['--preset=shadcn-react'],
    }
    for name, options in shadcn_cases.items():
        run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
             '--run-hooks=always', '--no-prompt', f'Project={name}', *options])
        validate_shadcn(output / name)
        print(f'PASS {name}', flush=True)
    run(['make', 'full', 'PROJECT=make-shadcn', 'UI=shadcn-react',
         f'OUTPUT_DIR={output}', f'SCAFFOLD={SCAFFOLD}'])
    validate_shadcn(output / 'make-shadcn')
    run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
         '--run-hooks=always', '--no-prompt', 'Project=shadcn-production-urls',
         'ui=shadcn-react', f'VITE_GLOB_API_URL={custom_api_url}',
         f'VITE_GLOB_AUTH_API_URL={custom_auth_api_url}'])
    validate_shadcn(output / 'shadcn-production-urls', custom_api_url, custom_auth_api_url)
    local_output = output / 'local-demos'
    run(['make', 'local', 'DEMO=tail-react', f'DEMOS_DIR={local_output}'])
    local_tail = local_output / 'tail-react'
    local_env = local_tail / '.env.development.local'
    env_text = local_env.read_text()
    assert 'VITE_PORT=3000\n' in env_text and f'AUTH_PROXY_TARGET={DEFAULT_DEV_AUTH_URL}\n' in env_text
    local_env.unlink()
    validate_tail(local_tail)
    local_env.write_text('VITE_PORT=5999\nAUTH_PROXY_TARGET=http://127.0.0.1:18080\n')
    run(['make', 'local', 'DEMO=tail-react', f'DEMOS_DIR={local_output}'])
    assert local_env.read_text() == 'VITE_PORT=5999\nAUTH_PROXY_TARGET=http://127.0.0.1:18080\n'
    run(['make', 'local', 'DEMO=custom-tail', 'UI=tail', f'DEMOS_DIR={local_output}',
         'HTTP_PORT=9190', 'AUTH_PROXY_TARGET=http://127.0.0.1:18080'])
    custom_tail = local_output / 'custom-tail'
    assert (custom_tail / 'src/App.tsx').is_file()
    assert 'env.VITE_PORT || "9190"' in (custom_tail / 'vite.config.ts').read_text()
    custom_env = (custom_tail / '.env.development.local').read_text()
    assert 'VITE_PORT=9190\n' in custom_env and 'AUTH_PROXY_TARGET=http://127.0.0.1:18080\n' in custom_env
    print('PASS local selection, explicit override, environment preservation', flush=True)

    for invalid in ['antd', 'element-plus', 'invalid']:
        name = f'invalid-{invalid}'
        run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}', '--run-hooks=always',
             '--no-prompt', f'Project={name}', f'ui={invalid}'], success=False)
        assert not (output / name).exists(), 'invalid selector wrote project files'
    run(['make', 'full', 'UI=invalid', 'PROJECT=invalid-make-selection',
         f'OUTPUT_DIR={output}'], success=False)
    assert not (output / 'invalid-make-selection').exists()
    print('PASS invalid UI selectors rejected', flush=True)
    # Use an isolated copy to simulate a future UI and locally installed artifacts.
    staged = output / 'staged-layout'
    shutil.copytree(LAYOUT, staged, symlinks=True, ignore=shutil.ignore_patterns(
        '.git', 'node_modules', '.pnpm-store', '__pycache__'))
    staged_ui = staged / '{{ .Project }}' / 'vben-antd-vue3'
    for relative in ['node_modules/fake/index.js',
                     'apps/web-antd/node_modules/fake/index.js',
                     '.pnpm-store/cache.json', 'apps/web-antd/dist/index.html',
                     'apps/web-antd/.env.development.local',
                     '.turbo/cache.json', '.vite/cache.json', 'install.log', 'dist.zip']:
        artifact = staged_ui / relative
        artifact.parent.mkdir(parents=True, exist_ok=True)
        artifact.write_text('[[scaffold invalid template scaffold]]')
    other = staged / '{{ .Project }}' / 'other-ui' / 'package.json'
    other.parent.mkdir(parents=True)
    other.write_text('[[scaffold invalid template scaffold]]')
    config = staged / 'scaffold.yml'
    config.write_text(config.read_text().replace('features:\n',
        "features:\n  - value: '{{ eq .Computed.ui_final \"other-ui\" }}'\n"
        "    globs: ['**/other-ui/**']\n"))
    run([SCAFFOLD, 'new', str(staged), f'--output-dir={output}',
         '--run-hooks=always', '--no-prompt', 'Project=isolated-ui'])
    validate_vben(output / 'isolated-ui')
    print('PASS Make entry, hooks, invalid selectors, asset integrity, workspace closure', flush=True)
    # Existing root files must not be overwritten while flattening the UI.
    conflict = output / 'conflict-ui'
    conflict.mkdir()
    (conflict / 'package.json').write_text('existing project')
    result = run([SCAFFOLD, 'new', str(LAYOUT), f'--output-dir={output}',
                  '--run-hooks=always', '--no-prompt', '--overwrite', 'Project=conflict-ui'], success=False)
    assert (conflict / 'package.json').read_text() == 'existing project'
    assert not (conflict / 'apps').exists(), 'hook moved files before conflict check'
    assert 'destination already exists' in result.stdout + result.stderr, result.stdout + result.stderr
    print('PASS UI selection, flat output, artifact exclusion, and collision protection', flush=True)
