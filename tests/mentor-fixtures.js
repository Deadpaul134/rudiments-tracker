// Fixture data for /api/mentor: two accounts, Tempo Studio (new) and legacy (old) record formats.
// Used by tests/mentor.spec.js and, as SQL, to seed a local D1 for `wrangler pages dev`:
//   node tests/mentor-fixtures.js > seed.sql
// All values are made up. Dates are relative to `now` so the default 90-day window always holds data.

const DAY = 864e5;
const PAUL = 'fixture-paul-sub';
const FRIEND = 'fixture-friend-sub';
const S8 = 'שמיניות', S16 = 'שש-עשריות';

function fixtures(now = Date.now()) {
  const at = (days, hours = 0) => new Date(now - days * DAY - hours * 36e5).toISOString();
  const day = (days) => at(days).slice(0, 10);
  const users = [
    { sub: PAUL, email: 'paul@example.test', name: 'Paul (fixture)', created_at: now - 400 * DAY, updated_at: now - DAY },
    { sub: FRIEND, email: 'friend@example.test', name: 'Friend (fixture)', created_at: now - 100 * DAY, updated_at: now - DAY },
  ];
  const r = (user_sub, kind, id, data, extra = {}) => ({ user_sub, kind, id, data, deleted: 0, updated_at: now - DAY, ...extra });
  const blk = (session, n, days, rud, bpm, rating, why, reps, extra = {}) =>
    r(PAUL, 'k', `${session}|${n}`, { date: at(days), session, day: 1, stage: 1, block: 'rudiments', part: 0, rud,
      subdiv: rud === 'flam' ? S8 : S16, bpm, rating, why, reps, min: 5, src: 'studio', ...extra });
  const paul = [
    // new format: baselines (plan start 40 days ago)
    r(PAUL, 'b', `single|${at(40)}`, { rud: 'single', subdiv: S16, bpm: 90, date: at(40), src: 'test' }),
    r(PAUL, 'b', `double|${at(40, -1)}`, { rud: 'double', subdiv: S16, bpm: 70, date: at(40, -1), src: 'test' }),
    r(PAUL, 'b', `para|${at(40, -2)}`, { rud: 'para', subdiv: S16, bpm: 85, date: at(40, -2), src: 'test' }),
    r(PAUL, 'b', `flam|${at(40, -3)}`, { rud: 'flam', subdiv: S8, bpm: 80, date: at(40, -3), src: 'test' }),
    // workouts: one old (outside the default window), two in it
    r(PAUL, 'w', 'w_old', { date: at(200), day: day(200), rot: 1, stage: 1, done: true, endedAt: at(200), minutes: 30, blocks: 6 }),
    r(PAUL, 'w', 'w_1', { date: at(30), day: day(30), rot: 1, stage: 1, done: true, endedAt: at(30), minutes: 31, blocks: 6 }),
    r(PAUL, 'w', 'w_2', { date: at(3), day: day(3), rot: 2, stage: 1, done: true, endedAt: at(3), minutes: 29, blocks: 6 }),
    // block results with ratings and "למה?" reasons
    blk('w_1', '2.0', 30, 'single', 70, 'clean', [], 2),
    blk('w_1', '2.1', 30, 'para', 65, 'ok', ['tension'], 2),
    blk('w_1', '3.0', 30, 'single', 85, 'clean', [], 0, { block: 'ladder', ladder: { base: 70, top: 85 } }),
    blk('w_2', '2.0', 3, 'double', 50, 'broke', ['weak', 'stops'], 1),
    blk('w_2', '2.1', 3, 'single', 74, 'clean', [], 2),
    blk('w_3', '2.0', 1, 'para', 66, 'clean', [], 1),                 // session without a workout record
    blk('w_3', '2.1', 1, 'flam', 60, null, [], 0),                     // not rated yet
    // an approved raise, based on the w_1 single block
    r(PAUL, 't', `single|${at(29)}`, { rud: 'single', subdiv: S16, from: 70, to: 74, date: at(29), kind: 'raise', basedOn: 'w_1|2.0' }),
    // adaptive plan (direction C): two clean 16-bar runs of double at 50 → auto raise to 54, then undone (back to 50)
    r(PAUL, 'r', 'r_1', { rud: 'double', block: 'rudiment', session: 'w_2', bpm: 50, subdiv: S16, bars: 16, rating: 'clean', clean: true, why: [], date: at(2, 3) }),
    r(PAUL, 'r', 'r_2', { rud: 'double', block: 'rudiment', session: 'w_2', bpm: 50, subdiv: S16, bars: 16, rating: 'clean', clean: true, why: [], date: at(2, 2) }),
    r(PAUL, 't', `double|${at(2, 1)}|a`, { rud: 'double', subdiv: S16, from: 50, to: 54, date: at(2, 1), kind: 'raise', auto: true, reason: 'clean-twice', basedOn: 'r_2' }),
    r(PAUL, 'u', 'u_1', { rud: 'double', targetId: `double|${at(2, 1)}|a`, revertsTo: 50, date: at(2, 0.5) }),
    r(PAUL, 'h', 'h_R', { rud: 'single', hand: 'R', bpm: 92, date: at(5) }),
    r(PAUL, 'h', 'h_L', { rud: 'single', hand: 'L', bpm: 84, date: at(5) }),
    r(PAUL, 'y', 'y_1', { block: 'technique', key: 'technique', rud: '', session: 'w_2', day: day(2), plannedSec: 180, remainingSec: 120, movedTo: 'rudiment:double', date: at(2, 4) }),
    r(PAUL, 'a', 'a_1', { block: 'warmup', key: 'warmup', rud: 'single', session: 'w_2', day: day(2), plannedSec: 240, actualSec: 240, date: at(2, 5) }),
    r(PAUL, 'a', 'a_2', { block: 'cooldown', key: 'cooldown', rud: 'single', session: '', day: day(2), plannedSec: 180, actualSec: 0, manual: true, date: at(2) }),
    // old format: legacy entries ("sub|date"), sessions and practice days
    r(PAUL, 'e', `single8|${at(60)}`, { date: at(60), clean: 120, hard: 130, broke: ['יד שמאל'], notes: 'בשמיניות' }),
    r(PAUL, 'e', `flamL|${at(20)}`, { date: at(20), clean: null, hard: null, broke: [], notes: '', kind: 'work', work: 80, rating: 'ok', subdiv: S8 }),
    r(PAUL, 'e', `dyn80|${at(10)}`, { date: at(10), clean: 80, hard: null, broke: [], notes: 'ברבעים' }),
    r(PAUL, 'e', `single16|${at(300)}`, { date: at(300), clean: 100, hard: null, broke: [], notes: '' }),
    r(PAUL, 's', 's_legacy1', { id: 's_legacy1', date: day(15), ts: day(15) + ' 18:30', minutes: 25, steps: 'חימום, פלאם', notes: 'fixture', kind: 'routine' }),
    r(PAUL, 'd', day(15), { on: 1, steps: { 0: true } }),
    r(PAUL, 'd', day(2), { on: 1 }),
    r(PAUL, 'p', 'weekly', ['single8']),
    // a tombstone: never returned
    r(PAUL, 'e', `drag|${at(5)}`, null, { deleted: 1 }),
  ];
  // the other account: distinctive values (bpm 222/223, "FRIEND-NOTE") that must never appear
  const friend = [
    r(FRIEND, 'b', `single|${at(10)}`, { rud: 'single', subdiv: S16, bpm: 222, date: at(10), src: 'test' }),
    r(FRIEND, 'k', 'wf|2.0', { date: at(2), session: 'wf', day: 1, stage: 1, block: 'rudiments', part: 0, rud: 'single', subdiv: S16, bpm: 223, rating: 'clean', why: [], reps: 2, src: 'studio' }),
    r(FRIEND, 'w', 'wf', { date: at(2), day: day(2), rot: 1, stage: 1, done: true, endedAt: at(2), minutes: 30, blocks: 6 }),
    r(FRIEND, 'e', `single8|${at(4)}`, { date: at(4), clean: 222, hard: null, broke: [], notes: 'FRIEND-NOTE' }),
    r(FRIEND, 's', 's_friend', { id: 's_friend', date: day(4), ts: day(4) + ' 10:00', minutes: 12, steps: '', notes: 'FRIEND-NOTE', kind: 'routine' }),
    r(FRIEND, 'd', day(1), { on: 1 }),
  ];
  // the unclaimed legacy sync-code table: belongs to nobody, never exposed
  const legacyRecords = [{ kind: 'e', id: `single8|${at(6)}`, data: { date: at(6), clean: 333, notes: 'LEGACY-TABLE' }, deleted: 0, updated_at: now - DAY }];
  return { now, users, userRecords: [...paul, ...friend], legacyRecords };
}

/** Insert the fixtures into a node:sqlite database created from migrations/. */
function seedSqlite(db, fx) {
  const u = db.prepare('INSERT INTO users (sub, email, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)');
  for (const x of fx.users) u.run(x.sub, x.email, x.name, x.created_at, x.updated_at);
  const ur = db.prepare('INSERT INTO user_records (user_sub, kind, id, data, deleted, updated_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?)');
  fx.userRecords.forEach((x, i) => ur.run(x.user_sub, x.kind, x.id, x.data == null ? null : JSON.stringify(x.data), x.deleted, x.updated_at, i + 1));
  const lr = db.prepare('INSERT INTO records (kind, id, data, deleted, updated_at, seq) VALUES (?, ?, ?, ?, ?, ?)');
  fx.legacyRecords.forEach((x, i) => lr.run(x.kind, x.id, JSON.stringify(x.data), x.deleted, x.updated_at, i + 1));
}

/** Same rows as SQL statements (for `wrangler d1 execute --local --file`). */
function toSql(fx) {
  const q = (v) => (v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
  const out = [];
  for (const x of fx.users) out.push(`INSERT INTO users (sub, email, name, created_at, updated_at) VALUES (${[x.sub, x.email, x.name, x.created_at, x.updated_at].map(q).join(', ')});`);
  fx.userRecords.forEach((x, i) => out.push(`INSERT INTO user_records (user_sub, kind, id, data, deleted, updated_at, seq) VALUES (${[x.user_sub, x.kind, x.id, x.data == null ? null : JSON.stringify(x.data), x.deleted, x.updated_at, i + 1].map(q).join(', ')});`));
  fx.legacyRecords.forEach((x, i) => out.push(`INSERT INTO records (kind, id, data, deleted, updated_at, seq) VALUES (${[x.kind, x.id, JSON.stringify(x.data), x.deleted, x.updated_at, i + 1].map(q).join(', ')});`));
  return out.join('\n') + '\n';
}

module.exports = { PAUL, FRIEND, fixtures, seedSqlite, toSql };

if (require.main === module) process.stdout.write(toSql(fixtures()));
