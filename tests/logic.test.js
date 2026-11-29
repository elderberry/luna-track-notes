// Runs against Luna.MockEngine: no LUNA needed. `npm test`.
import { describe, expect, it } from 'vitest';
import { Luna } from '@uaudio/luna-builder-sdk';

globalThis.Luna = Luna; // logic.js is a classic script that reads the Luna global
await import('../logic.js');
const notes = globalThis.TrackNotes;

async function connected(engine = new Luna.MockEngine()) {
  if (!engine.value('/sessions/abc', 'name')) {
    engine.addSession('abc', { name: 'Demo', tracks: ['Vocal', 'Bass', 'Drums'] });
  }
  await engine.settled();
  const luna = await Luna.connect({ port_: engine.port() });
  const session = await luna.session();
  await notes.load(session);
  return { engine, luna, session };
}

/** Select tracks as clicking them in LUNA would. */
async function select(engine, luna, session, trackUids) {
  await session.context.select({ trackUids });
  await engine.settled();
  await luna.settled();
}

describe('Track Notes', () => {
  it('shows no pad while no track is selected', async () => {
    const { session } = await connected();
    expect(notes.rows(session)).toEqual([]);
  });

  it('shows only the selected track, empty and expanded', async () => {
    const { engine, luna, session } = await connected();
    await select(engine, luna, session, ['Bass']);
    const rows = notes.rows(session);
    expect(rows.map((r) => r.name)).toEqual(['Bass']);
    expect(rows[0]).toMatchObject({ text: '', preview: '', hasNote: false, collapsed: false });
  });

  it('shows every selected track, in track order', async () => {
    const { engine, luna, session } = await connected();
    await select(engine, luna, session, ['Drums', 'Vocal']);
    expect(notes.rows(session).map((r) => r.name)).toEqual(['Vocal', 'Drums']);
  });

  it('follows the selection to another track and keeps each note', async () => {
    const { engine, luna, session } = await connected();
    await select(engine, luna, session, ['Vocal']);
    await notes.setText(session, 'Vocal', 'Spoken word passage');
    await select(engine, luna, session, ['Bass']);
    expect(notes.rows(session).map((r) => [r.name, r.text])).toEqual([['Bass', '']]);
    await select(engine, luna, session, ['Vocal']);
    expect(notes.rows(session).map((r) => [r.name, r.text])).toEqual([['Vocal', 'Spoken word passage']]);
  });

  it('falls back to the last clicked track when the selection holds none', async () => {
    const { engine, luna, session } = await connected();
    await session.context.lastSelectedTrack.set('Drums');
    await engine.settled();
    await luna.settled();
    expect(notes.rows(session).map((r) => r.name)).toEqual(['Drums']);
  });

  it('ignores a selected id that is not a visible track', async () => {
    const { engine, luna, session } = await connected();
    await select(engine, luna, session, ['gone', 'Bass']);
    expect(notes.selectedIds(session)).toEqual(['Bass']);
  });

  it('saves a note on its own track', async () => {
    const { engine, luna, session } = await connected();
    await notes.setText(session, 'Vocal', 'Record the spoken word passage\nafter the second chorus');
    await engine.settled();
    await luna.settled();
    await select(engine, luna, session, ['Vocal', 'Bass']);
    const [vocal, bass] = notes.rows(session);
    expect(vocal).toMatchObject({
      text: 'Record the spoken word passage\nafter the second chorus',
      preview: 'Record the spoken word passage',
      hasNote: true,
    });
    expect(bass).toMatchObject({ text: '', hasNote: false });
  });

  it('overwrites a note when it is edited again', async () => {
    const { engine, session } = await connected();
    await notes.setText(session, 'Bass', 'first');
    await notes.setText(session, 'Bass', 'second');
    await engine.settled();
    expect(notes.note(session, 'Bass').text).toBe('second');
    expect(engine.value(`/sessions/abc/storage/${notes.CONTEXT}/Bass`, 'text')).toBe('second');
  });

  it('keeps notes in the session for the next visit', async () => {
    const first = await connected();
    await notes.setText(first.session, 'Vocal', 'Double the chorus');
    await notes.setCollapsed(first.session, 'Vocal', true);
    await first.engine.settled();

    // A second client on the same engine stands in for reopening the Add On.
    const second = await connected(first.engine);
    expect(notes.note(second.session, 'Vocal')).toEqual({ text: 'Double the chorus', collapsed: true });
  });

  it('collapses and expands one pad', async () => {
    const { engine, luna, session } = await connected();
    await select(engine, luna, session, ['Bass', 'Drums']);
    await notes.setCollapsed(session, 'Drums', true);
    expect(notes.rows(session).map((r) => r.collapsed)).toEqual([false, true]);
    await notes.setCollapsed(session, 'Drums', false);
    expect(notes.rows(session).map((r) => r.collapsed)).toEqual([false, false]);
  });

  it('does not write when nothing changed', async () => {
    const { engine, session } = await connected();
    await notes.setText(session, 'Vocal', 'same');
    const before = engine.requests.length;
    await notes.setText(session, 'Vocal', 'same');
    expect(engine.requests.length).toBe(before);
  });

  it('starts with an empty, expanded session note', async () => {
    const { session } = await connected();
    expect(notes.sessionNote(session)).toEqual({ text: '', collapsed: false, preview: '', hasNote: false });
  });

  it('saves the session note apart from the track notes', async () => {
    const { engine, luna, session } = await connected();
    await notes.setText(session, 'Vocal', 'Tune the bridge');
    await notes.setSessionText(session, 'Mix is due Friday\nSend stems to the label');
    await engine.settled();
    await luna.settled();
    expect(notes.sessionNote(session)).toMatchObject({
      text: 'Mix is due Friday\nSend stems to the label',
      preview: 'Mix is due Friday',
      hasNote: true,
    });
    expect(notes.note(session, 'Vocal').text).toBe('Tune the bridge');
    expect(engine.value(`/sessions/abc/storage/${notes.SESSION_CONTEXT}/${notes.SESSION_RECORD}`, 'text')).toBe(
      'Mix is due Friday\nSend stems to the label',
    );
    // Nothing of the session note lands among the track notes, selected or not.
    await select(engine, luna, session, ['Vocal', 'Bass', 'Drums']);
    expect(notes.rows(session).map((r) => r.text)).toEqual(['Tune the bridge', '', '']);
  });

  it('is not confused by a track whose id is the session record name', async () => {
    const engine = new Luna.MockEngine();
    engine.addSession('abc', { name: 'Demo', tracks: [notes.SESSION_RECORD, 'Bass'] });
    const { session } = await connected(engine);
    await notes.setText(session, notes.SESSION_RECORD, 'a track note');
    await notes.setSessionText(session, 'the session note');
    await engine.settled();
    expect(notes.note(session, notes.SESSION_RECORD).text).toBe('a track note');
    expect(notes.sessionNote(session).text).toBe('the session note');
  });

  it('keeps the session note and its fold for the next visit', async () => {
    const first = await connected();
    await notes.setSessionText(first.session, 'Reference: the rough from May');
    await notes.setSessionCollapsed(first.session, true);
    await first.engine.settled();

    const second = await connected(first.engine);
    expect(notes.sessionNote(second.session)).toMatchObject({ text: 'Reference: the rough from May', collapsed: true });
    await notes.setSessionCollapsed(second.session, false);
    expect(notes.sessionNote(second.session).collapsed).toBe(false);
  });

  it('does not write the session note when nothing changed', async () => {
    const { engine, session } = await connected();
    await notes.setSessionText(session, 'same');
    const before = engine.requests.length;
    await notes.setSessionText(session, 'same');
    expect(engine.requests.length).toBe(before);
  });

  it('previews the first line that has text', () => {
    expect(notes.preview('\n  \n  Tune the bridge  \nmore')).toBe('Tune the bridge');
    expect(notes.preview('   ')).toBe('');
  });

  it('turns a packed ARGB colour into CSS', () => {
    expect(notes.colorCss(0xffff8000)).toBe('rgb(255, 128, 0)');
    expect(notes.colorCss(0)).toBe('');
    expect(notes.colorCss(undefined)).toBe('');
  });
});
