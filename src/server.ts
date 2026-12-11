import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { limitsFromEnv } from './shared.js';
import { usersFromEnv } from './identity.js';
import { pushFromEnv } from './push.js';

const port = Number(process.env.PORT ?? 3000);
// USERS_FILE: the people agents can ask; each browser picks one of them for its inbox.
const users = await usersFromEnv();
// PUSH_VAPID_PUBLIC_KEY, PUSH_VAPID_PRIVATE_KEY, PUSH_SUBJECT: Web Push to the devices people enable (all or none).
const push = pushFromEnv();
// Default artifacts ship in ./seed next to dist/ (built by scripts/build-seed.mjs). SEED=false turns seeding off.
const seedDir = process.env.SEED === 'false' ? undefined : process.env.SEED_DIR ?? fileURLToPath(new URL('../seed', import.meta.url));
// Shared browser libraries (diagrams, highlighting, d3) in ./libs/dist next to dist/ (scripts/build-libs.mjs).
const libsDir = process.env.LIBS_DIR ?? fileURLToPath(new URL('../libs/dist', import.meta.url));
const app = await buildApp({
  dataDir: process.env.DATA_DIR ?? './data',
  publicUrl: process.env.PUBLIC_BASE_URL ?? `http://localhost:${port}`,
  logger: true,
  previews: process.env.PREVIEWS !== 'false',
  seedDir,
  libsDir,
  // ARTIFACT_TOKEN protects publishing, metadata, archive and purge. Reading and saved answers/comments stay open.
  token: process.env.ARTIFACT_TOKEN || undefined,
  // Origin of share links (/share/<token>/), e.g. a public hostname; defaults to PUBLIC_BASE_URL.
  shareBaseUrl: process.env.SHARE_BASE_URL || undefined,
  limits: limitsFromEnv(),
  users,
  push
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    // Abort idle/long-running HTTP connections after a grace period.
    const timeout = setTimeout(() => process.exit(1), 15000).unref();
    void app.close().then(() => { clearTimeout(timeout); process.exit(0); });
  });
}
await app.listen({ port, host: process.env.HOST ?? '0.0.0.0' });
