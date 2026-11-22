// Track Notes: logic that does not touch the DOM, so tests can exercise it against Luna.MockEngine.
//
// Notes live in the session's storage, so they are saved with the session and follow it to
// another computer. One storage record per track (named by the track's id) with two fields:
// `text` (the note) and `collapsed` (whether its pad is folded). Only the tracks selected in
// LUNA are shown; every track keeps its own note.

const CONTEXT = 'se.strawberryhill.track-notes.tracks';

const TrackNotes = {
  CONTEXT,

  /** The storage context that holds every track's note. */
  store(session) {
    return session.storage.context(CONTEXT);
  },

  /** Fetch the stored notes. Call once per session before reading any. */
  async load(session) {
    await TrackNotes.store(session).load();
  },

  /** One track's note. A track without one has empty text and an expanded pad. */
  note(session, trackId) {
    const store = TrackNotes.store(session);
    const text = store.value(trackId, 'text').value;
    const collapsed = store.value(trackId, 'collapsed').value;
    return { text: typeof text === 'string' ? text : '', collapsed: collapsed === true };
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

  /** Write one field of a track's record, creating it the first time. */
  async write(session, trackId, field, value) {
    const store = TrackNotes.store(session);
    const prop = store.value(trackId, field);
    if (prop.value === value) return;
    if (prop.value === undefined) {
      // `add` keeps the value of a field that already exists, so check before leaving.
      await store.add(trackId, field, value);
      if (prop.value === value) return;
    }
    await store.set(trackId, field, value);
  },

  /** Save a track's note. */
  async setText(session, trackId, text) {
    await TrackNotes.write(session, trackId, 'text', text);
  },

  /** Fold or unfold a track's pad. */
  async setCollapsed(session, trackId, collapsed) {
    await TrackNotes.write(session, trackId, 'collapsed', collapsed);
  },

};

globalThis.TrackNotes = TrackNotes;
