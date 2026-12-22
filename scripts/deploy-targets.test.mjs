import assert from 'node:assert/strict'
import { test } from 'node:test'

import { detectDeployTargets } from './lib/deploy-targets.mjs'

const IMAGE = ['Container image']
const NPM = ['npm package publish']
const HASH_SPELLING_AFD = 'b906affcce14559ad1aafd4ab0e942779e9f58b1'

const cases = [
  [
    'an npm release is not a container image',
    "registry-url: 'https://registry.npmjs.org'\n- run: npm publish",
    NPM,
  ],
  ['an npm registry alone publishes nothing', "registry-url: 'https://registry.npmjs.org'", []],
  ['a pinned commit hash is not a target', `- uses: pnpm/action-setup@${HASH_SPELLING_AFD} # v4`, []],
  ['a comment is not a deploy', '# docker push happens elsewhere\n- run: npm test # then npm publish', []],
  ['a link to a file is not blob storage', 'body: https://github.com/acme/app/blob/main/README.md', []],
  ['running containers for tests', '- run: docker compose up -d\n- run: docker logs app', []],
  ['a job that runs in a container', 'container:\n  image: ghcr.io/acme/ci:1', []],

  ['docker push', '- run: docker push ghcr.io/acme/app', IMAGE],
  ['docker compose push', '- run: docker compose -f prod.yml push', IMAGE],
  ['buildx over several lines', 'docker buildx build \\\n  --tag app \\\n  --push .', IMAGE],
  ['retagging an image', 'docker buildx imagetools create -t app:2 app:1', IMAGE],
  ['an action that pushes', 'uses: docker/build-push-action@v6\nwith:\n  push: true', IMAGE],
  ['an action that only builds', 'on:\n  push:\nuses: docker/build-push-action@v6\nwith:\n  push: false', []],

  ['flags before publish', '- run: pnpm -r --filter ./packages/a publish', NPM],
  ['yarn workspaces', '- run: yarn workspace @acme/ui npm publish', NPM],
  ['a staged publish', '- run: npm stage publish --provenance', NPM],
  ['changesets', '- uses: changesets/action@v1', NPM],
  ['a release script with npm access', 'id-token: write\n- run: pnpm run ci-publish', NPM],
  ['a release script without npm access', '- run: npm run release', []],
  ['a dry run', '- run: npm publish --dry-run', []],
  ['another tool that publishes', '- run: pnpm exec pkg-pr-new publish\n- run: pnpm pkg-pr-new publish', []],
  ['words on separate lines', '- run: npm ci\n- name: x\n- run: npm\n  publish', []],

  ['a static web app', '- uses: Azure/static-web-apps-deploy@v1', ['Azure Static Web App']],
  ['a blob upload', 'az storage blob upload-batch -d web', ['Azure Blob ($web static site)']],
  ['a cache purge', 'az afd endpoint purge --domains acme.example', ['Azure Front Door/CDN purge']],
  ['a web app', '- uses: azure/webapps-deploy@v3', ['Azure App Service/Functions']],
  ['a Forge app', '- run: npx forge deploy -e production', ['Atlassian Forge']],
  ['several targets', '- run: npm publish\n- run: docker push acme/app', [...IMAGE, ...NPM]],
]

for (const [name, workflow, expected] of cases) {
  test(`deploy targets: ${name}`, () => {
    assert.deepEqual(detectDeployTargets(workflow), expected)
  })
}
