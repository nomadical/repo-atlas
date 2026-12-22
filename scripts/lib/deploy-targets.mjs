const PINNED_COMMIT = /@[0-9a-f]{40}\b/gi
const COMMENT = /(^|\s)#.*$/gm

// Comments mention deploys that don't happen, and a commit hash can spell out a word like "afd".
const withoutNoise = (text) => text.replace(COMMENT, '$1').replace(PINNED_COMMIT, '')

const DOCKER_ACTION = /docker\/(build-push|bake)-action/i
// `push: true` or an expression: the bare `push:` trigger and `push: false` don't publish an image.
const ACTION_PUSHES = /^\s*push:\s*['"]?(true|\$\{\{)|push=true|type=registry/im
const IMAGE_PUSH_COMMAND =
  /\b(docker|podman|buildah) ([^\n;&|]* )?push\b|\bdocker (buildx )?(build|bake)\b[^\n;&|]* --push\b|\bdocker buildx imagetools create\b|\baz acr build\b/i

// Only flags and npm's own subcommands may come before `publish`: `pnpm exec some-tool publish`
// publishes with some-tool, not to npm.
const NPM_PUBLISH_COMMAND =
  /\b(npm|pnpm|yarn|bun|lerna)( +(-\S+( +(?!publish\b)[^-\s]\S*)?|workspace +\S+|stage|npm))* +publish\b(?![^\n]*--dry-run)/i
const NPM_PUBLISH_ACTION = /changesets\/action|js-devtools\/npm-publish|\bsemantic-release\b/i
const RELEASE_SCRIPT = /\b(npm|pnpm|yarn|bun) +run +[\w:-]*(publish|release)\b/i
// `id-token: write` is how npm's trusted publishing signs in without a token.
const NPM_CREDENTIALS = /registry\.npmjs|npm\.pkg\.github\.com|NODE_AUTH_TOKEN|NPM_TOKEN|id-token: *write/i

const LINE_CONTINUATION = /\\\n\s*/g

// The names are what config.json `deployTargets[].match` is tested against, so don't rename them.
// A workflow can match several.
const DEPLOY_TARGETS = [
  [
    'Azure Static Web App',
    (text) => /azure\/static-web-apps-deploy|azurestaticapps\.net|\bswa deploy\b/i.test(text),
  ],
  [
    'Azure Blob ($web static site)',
    (text) => /\baz storage blob (upload|sync|copy)|\bazcopy\b|\.(web|blob)\.core\.windows\.net/i.test(text),
  ],
  ['Azure Front Door/CDN purge', (text) => /\baz (afd|cdn|network front-door)\b/i.test(text)],
  [
    'Container image',
    (text) => (DOCKER_ACTION.test(text) && ACTION_PUSHES.test(text)) || IMAGE_PUSH_COMMAND.test(text),
  ],
  ['Atlassian Forge', (text) => /\bforge deploy\b/i.test(text)],
  [
    'npm package publish',
    (text) =>
      NPM_PUBLISH_COMMAND.test(text) ||
      NPM_PUBLISH_ACTION.test(text) ||
      (RELEASE_SCRIPT.test(text) && NPM_CREDENTIALS.test(text)),
  ],
  [
    'Azure App Service/Functions',
    (text) => /azure\/(webapps-deploy|functions-action)|\baz (webapp|functionapp) deploy/i.test(text),
  ],
]

export function detectDeployTargets(workflowText) {
  const text = withoutNoise(workflowText).replace(LINE_CONTINUATION, ' ')
  return DEPLOY_TARGETS.filter(([, deploysTo]) => deploysTo(text)).map(([name]) => name)
}
