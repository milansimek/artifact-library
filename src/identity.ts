/* Who is asking: the person a browser picked from USERS_FILE, remembered in the artifact_person cookie. It is a filter
 * so messages reach the right person, not a login: keep the server behind your own access control. On a server with
 * one person, every request is that person and nobody picks. */
import { readFile } from 'node:fs/promises';
import type { IncomingHttpHeaders } from 'node:http';
import { ArtifactError } from './shared.js';

export interface User { id: string; name: string }

/** The cookie that holds the id of the person a browser picked. */
export const PERSON_COOKIE = 'artifact_person';

/** Validates the USERS_FILE document: {"users":[{"id","name"}]}. */
export function parseUsers(value: unknown, source = 'USERS_FILE'): User[] {
  const fail = (message: string): never => { throw new Error(`${source}: ${message}`); };
  if (!value || typeof value !== 'object' || !Array.isArray((value as { users?: unknown }).users)) fail('expected {"users": [...]}');
  const users = (value as { users: unknown[] }).users;
  if (users.length === 0) fail('lists no users');
  const ids = new Set<string>();
  return users.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return fail(`users[${index}] must be an object`);
    const { id, name, ...rest } = entry as Record<string, unknown>;
    const at = `users[${index}]${typeof id === 'string' ? ` (${id})` : ''}`;
    if (Object.keys(rest).length) fail(`${at} has unknown fields: ${Object.keys(rest).join(', ')}`);
    if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 64) fail(`${at}.id must be a lowercase slug (letters, numbers, separating hyphens)`);
    if (ids.has(id as string)) fail(`${at}.id is used twice`);
    ids.add(id as string);
    if (typeof name !== 'string' || !name.trim()) fail(`${at}.name must be a non-empty string`);
    return { id: id as string, name: (name as string).trim() };
  });
}

/** The people in USERS_FILE, or undefined when it is unset. Throws a clear message on an invalid file (startup fails). */
export async function usersFromEnv(env: NodeJS.ProcessEnv = process.env): Promise<User[] | undefined> {
  const file = env.USERS_FILE || undefined; // empty counts as unset
  if (!file) return undefined;
  let text: string;
  try { text = await readFile(file, 'utf8'); } catch (error) { throw new Error(`USERS_FILE ${file} cannot be read: ${(error as Error).message}`); }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch (error) { throw new Error(`USERS_FILE ${file} is not valid JSON: ${(error as Error).message}`); }
  return parseUsers(parsed, `USERS_FILE ${file}`);
}

/** The person rides on a cookie the browser sends with every request, so a page on another site must not make a
 *  person's browser write as them. Refuse writes a browser marks as cross-site; requests without Sec-Fetch-Site (the
 *  CLI, agents) pass. */
export function refuseCrossSite(headers: IncomingHttpHeaders) {
  const site = headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin' && site !== 'none') throw new ArtifactError('CROSS_SITE_REQUEST', 'This change must come from a page of this server', 403);
}

/** The people the server knows (USERS_FILE) and which of them a request's browser picked. */
export class People {
  private byId: Map<string, User>;
  constructor(readonly users: User[]) { this.byId = new Map(users.map(user => [user.id, user])); }

  get(id: unknown): User | undefined { return typeof id === 'string' ? this.byId.get(id) : undefined; }
  /** The only person of a one-person server, who never picks. */
  get only(): User | undefined { return this.users.length === 1 ? this.users[0] : undefined; }
  /** The person this browser picked (the cookie), never an agent: the CLI sends no cookie. */
  picked(headers: IncomingHttpHeaders): User | undefined {
    const match = new RegExp(`(?:^|;\\s*)${PERSON_COOKIE}=([^;]*)`).exec(headers.cookie ?? '');
    return match ? this.get(match[1]) : undefined;
  }
  /** Whose inbox, devices and count a request sees: the person picked, or on a one-person server that person. */
  person(headers: IncomingHttpHeaders): User | undefined { return this.picked(headers) ?? this.only; }
}
