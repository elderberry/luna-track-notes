// Track Notes: logic that does not touch the DOM, so tests can exercise it against Luna.MockEngine.
//
// Notes live in the session's storage, so they are saved with the session and follow it to
// another computer. One storage record per track (named by the track's id) with two fields:
// `text` (the note) and `collapsed` (whether its pad is folded). Only the tracks selected in
// LUNA are shown; every track keeps its own note.
//
// The session has one note of its own, for what concerns the whole session. It is a record
// with the same two fields in a context of its own, so it can never be mistaken for a track's.

const CONTEXT = 'se.strawberryhill.track-notes.tracks';
const SESSION_CONTEXT = 'se.strawberryhill.track-notes.session';
const SESSION_RECORD = 'session';

/** Read one record as a note. A record that does not exist is empty text and expanded. */
function readNote(store, record) {
  const text = store.value(record, 'text').value;
  const collapsed = store.value(record, 'collapsed').value;
  return { text: typeof text === 'string' ? text : '', collapsed: collapsed === true };
}

/** Write one field of a record, creating it the first time. */
async function writeField(store, record, field, value) {
  const prop = store.value(record, field);
  if (prop.value === value) return;
  if (prop.value === undefined) {
    // `add` keeps the value of a field that already exists, so check before leaving.
    await store.add(record, field, value);
    if (prop.value === value) return;
  }
  await store.set(record, field, value);
}

const TrackNotes = {
  CONTEXT,
  SESSION_CONTEXT,
  SESSION_RECORD,

  /** The storage context that holds every track's note. */
  store(session) {
    return session.storage.context(CONTEXT);
  },

  /** Fetch the stored notes. Call once per session before reading any. */
  async load(session) {
    await Promise.all([TrackNotes.store(session).load(), TrackNotes.sessionStore(session).load()]);
  },

  /** One track's note. A track without one has empty text and an expanded pad. */
  note(session, trackId) {
    return readNote(TrackNotes.store(session), trackId);
  },

  /** The storage context that holds the session's own note. */
  sessionStore(session) {
    return session.storage.context(SESSION_CONTEXT);
  },

  /** The session's own note, with what the page shows of it. */
  sessionNote(session) {
    const note = readNote(TrackNotes.sessionStore(session), SESSION_RECORD);
    return { ...note, preview: TrackNotes.preview(note.text), hasNote: note.text.trim() !== '' };
  },

  /** Save the session's own note. */
  async setSessionText(session, text) {
    await writeField(TrackNotes.sessionStore(session), SESSION_RECORD, 'text', text);
  },

  /** Fold or unfold the session's own note. */
  async setSessionCollapsed(session, collapsed) {
    await writeField(TrackNotes.sessionStore(session), SESSION_RECORD, 'collapsed', collapsed);
  },

  /** The first non-empty line of a note, shown on a collapsed pad. */
  preview(text) {
    const line = text.split('\n').find((l) => l.trim() !== '');
    return line ? line.trim() : '';
  },

  /** A track colour (packed ARGB integer) as CSS, or '' when the track has none. */
  colorCss(argb) {
    if (typeof argb !== 'number' || argb >>> 24 === 0) return '';
    return `rgb(${(argb >>> 16) & 255}, ${(argb >>> 8) & 255}, ${argb & 255})`;
  },

  /**
   * Ids of the tracks selected in LUNA. When the selection holds no track, the track the user
   * last clicked counts as selected. Empty when neither names a visible track.
   */
  selectedIds(session) {
    const visible = new Set(session.visibleTracks.map((t) => t.id));
    const selected = (session.context.selectionTracks.value ?? []).filter((id) => visible.has(id));
    if (selected.length > 0) return selected;
    const last = session.context.lastSelectedTrack.value;
    return last && visible.has(last) ? [last] : [];
  },

  /** One pad per selected track, in LUNA's track order. */
  rows(session) {
    const focusedId = session.context.lastSelectedTrack.value;
    const selected = new Set(TrackNotes.selectedIds(session));
    return session.visibleTracks.filter((t) => selected.has(t.id)).map((track) => {
      const note = TrackNotes.note(session, track.id);
      return {
        id: track.id,
        name: track.name.value ?? track.id,
        color: TrackNotes.colorCss(track.color.value),
        text: note.text,
        preview: TrackNotes.preview(note.text),
        hasNote: note.text.trim() !== '',
        collapsed: note.collapsed,
        focused: track.id === focusedId,
      };
    });
  },

  /** Save a track's note. */
  async setText(session, trackId, text) {
    await writeField(TrackNotes.store(session), trackId, 'text', text);
  },

  /** Fold or unfold a track's pad. */
  async setCollapsed(session, trackId, collapsed) {
    await writeField(TrackNotes.store(session), trackId, 'collapsed', collapsed);
  },

};

globalThis.TrackNotes = TrackNotes;
