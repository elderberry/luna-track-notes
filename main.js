// Track Notes: DOM wiring. Connects to LUNA, follows the focused session and shows the
// session's own note at the top and, under it, the note pad of each track selected in LUNA. logic.js reads and writes the notes; this file only renders and listens.
// Every listener returned by onChange is kept so it can be released when the session changes.

const $ = (id) => document.getElementById(id);
const SAVE_DELAY_MS = 400;

let luna;
let session;
let releases = [];
let trackReleases = [];
// The session's own note is keyed by SESSION wherever a track's note is keyed by its track id.
const SESSION = Symbol('session');
let sessionPad;
let sessionLoaded = false; // the bound session's notes are loaded, so its pad can be written in
const pads = new Map(); // track id -> { el, name, preview, textarea }
const pending = new Map(); // key -> { timer, session, text }: typed but not yet saved
const folding = new Map(); // key -> collapsed: clicked but not yet saved
let saving = Promise.resolve();

const padFor = (key) => (key === SESSION ? sessionPad : pads.get(key));
const writeText = (bound, key, text) =>
  key === SESSION ? TrackNotes.setSessionText(bound, text) : TrackNotes.setText(bound, key, text);
const writeCollapsed = (bound, key, collapsed) =>
  key === SESSION ? TrackNotes.setSessionCollapsed(bound, collapsed) : TrackNotes.setCollapsed(bound, key, collapsed);

const releaseAll = (list) => {
  for (const u of list) u();
  list.length = 0;
};

function showError(e) {
  $('error').textContent = e ? `Could not save: ${e.message ?? e}` : '';
  $('error').hidden = !e;
}

/** Run saves one after another, so a later edit never lands before an earlier one. */
function enqueue(job) {
  saving = saving.then(job).then(() => showError(null), showError);
  return saving;
}

function saveNow(trackId) {
  const entry = pending.get(trackId);
  if (!entry) return saving;
  clearTimeout(entry.timer);
  pending.delete(trackId);
  return enqueue(() => writeText(entry.session, trackId, entry.text));
}

function saveSoon(trackId, text) {
  clearTimeout(pending.get(trackId)?.timer);
  pending.set(trackId, { session, text, timer: setTimeout(() => saveNow(trackId), SAVE_DELAY_MS) });
}

function saveAllNow() {
  for (const id of [...pending.keys()]) saveNow(id);
  return saving;
}

/** Fold or unfold a pad at once and save it; until the save lands, render() keeps the click. */
function setCollapsed(trackId, collapsed) {
  const pad = padFor(trackId);
  if (pad) paintCollapsed(pad, collapsed, pad.textarea.value);
  folding.set(trackId, collapsed);
  const bound = session;
  return enqueue(() => writeCollapsed(bound, trackId, collapsed)).then(() => {
    if (folding.get(trackId) === collapsed) folding.delete(trackId);
  });
}

function fitHeight(textarea) {
  textarea.style.height = 'auto';
  textarea.style.height = `${textarea.scrollHeight + 2}px`;
}

function createPad(trackId) {
  const el = document.createElement('section');
  el.className = 'pad';
  el.innerHTML = `
    <button class="head" type="button">
      <span class="chevron" aria-hidden="true"></span>
      <span class="swatch" aria-hidden="true"></span>
      <span class="name"></span>
      <span class="preview"></span>
    </button>
    <textarea rows="3" spellcheck="true" placeholder="Notes for this track…"></textarea>`;
  return wirePad(el, trackId);
}

/** Collect a pad's elements and make its header fold it and its text save itself. */
function wirePad(el, key) {
  const pad = {
    el,
    head: el.querySelector('.head'),
    swatch: el.querySelector('.swatch'),
    name: el.querySelector('.name'),
    preview: el.querySelector('.preview'),
    textarea: el.querySelector('textarea'),
  };
  pad.head.onclick = () => {
    const collapsed = !el.classList.contains('collapsed');
    setCollapsed(key, collapsed);
    if (!collapsed) pad.textarea.focus();
  };
  pad.textarea.oninput = () => {
    fitHeight(pad.textarea);
    el.classList.toggle('has-note', pad.textarea.value.trim() !== '');
    saveSoon(key, pad.textarea.value);
  };
  pad.textarea.onblur = () => saveNow(key);
  return pad;
}

/** Say what is going on in place of the session's name, with no note to write in. */
function setStatus(text) {
  sessionLoaded = false;
  sessionPad.name.textContent = text;
  sessionPad.el.classList.add('inactive');
  sessionPad.el.classList.remove('collapsed', 'has-note');
  sessionPad.head.disabled = true;
  sessionPad.head.removeAttribute('aria-expanded');
  sessionPad.preview.textContent = '';
}

/** The session's name and its own note. `fresh` replaces the text even while it has focus. */
function renderSession(fresh = false) {
  if (!sessionLoaded) return;
  const pad = sessionPad;
  const note = TrackNotes.sessionNote(session);
  pad.name.textContent = session.name.value ?? session.uid;
  pad.el.classList.remove('inactive');
  pad.head.disabled = false;
  const editing = !fresh && (document.activeElement === pad.textarea || pending.has(SESSION));
  if (!editing && pad.textarea.value !== note.text) pad.textarea.value = note.text;
  pad.el.classList.toggle('has-note', pad.textarea.value.trim() !== '');
  paintCollapsed(pad, folding.get(SESSION) ?? note.collapsed, pad.textarea.value);
}

function paintCollapsed(pad, collapsed, text) {
  pad.el.classList.toggle('collapsed', collapsed);
  pad.head.setAttribute('aria-expanded', String(!collapsed));
  pad.preview.textContent = collapsed ? TrackNotes.preview(text) : '';
  if (!collapsed) fitHeight(pad.textarea);
}

function render() {
  renderSession();
  const root = $('tracks');
  const rows = session && sessionLoaded ? TrackNotes.rows(session) : [];
  const ids = new Set(rows.map((r) => r.id));
  for (const [id, pad] of pads) {
    if (!ids.has(id)) {
      saveNow(id); // deselected while typing: the note is saved before its pad goes
      pad.el.remove();
      pads.delete(id);
    }
  }
  rows.forEach((row, index) => {
    let pad = pads.get(row.id);
    if (!pad) {
      pad = createPad(row.id);
      pads.set(row.id, pad);
    }
    // Only move a pad that is out of place: moving the one being typed in would drop its focus.
    if (root.children[index] !== pad.el) root.insertBefore(pad.el, root.children[index] ?? null);
    pad.name.textContent = row.name;
    pad.swatch.style.background = row.color || '';
    pad.el.classList.toggle('focused', row.focused && rows.length > 1);
    // Never overwrite text the user is typing or that is still waiting to be saved.
    const editing = document.activeElement === pad.textarea || pending.has(row.id);
    if (!editing && pad.textarea.value !== row.text) pad.textarea.value = row.text;
    pad.el.classList.toggle('has-note', pad.textarea.value.trim() !== '');
    paintCollapsed(pad, folding.get(row.id) ?? row.collapsed, pad.textarea.value);
  });
  $('empty').hidden = rows.length > 0 || !sessionLoaded;
  $('tools').hidden = rows.length < 2;
}

/**
 * Follow each track's name, colour and stored note; called again whenever the track list
 * changes. Every track is followed, selected or not, so selecting one needs no new listeners.
 */
function watchTracks() {
  releaseAll(trackReleases);
  for (const track of session.visibleTracks) {
    trackReleases.push(track.name.onChange(render));
    trackReleases.push(track.color.onChange(render));
    // The stored note itself, for changes made by another open copy of this Add On.
    const store = TrackNotes.store(session);
    trackReleases.push(store.value(track.id, 'text').onChange(render));
    trackReleases.push(store.value(track.id, 'collapsed').onChange(render));
  }
  render();
}

async function bindSession() {
  await saveAllNow();
  releaseAll(releases);
  releaseAll(trackReleases);
  folding.clear();
  const previous = sessionLoaded ? session : undefined;
  session = luna.sessions.current();
  if (!session) {
    setStatus('No session open');
    render();
    return;
  }
  const bound = session;
  if (session !== previous) {
    setStatus('Loading…');
    render(); // the previous session's pads go while this one loads
  }
  await session.ready();
  try {
    await TrackNotes.load(session);
  } catch (e) {
    if (session === bound) setStatus(`This LUNA cannot store notes in the session (${e.code ?? e.message})`);
    return;
  }
  if (session !== bound) return; // the user switched sessions while this one was loading
  sessionLoaded = true;
  renderSession(session !== previous);
  const sessionStore = TrackNotes.sessionStore(session);
  releases.push(session.name.onChange(render));
  // The stored session note, for changes made by another open copy of this Add On.
  releases.push(sessionStore.value(TrackNotes.SESSION_RECORD, 'text').onChange(render));
  releases.push(sessionStore.value(TrackNotes.SESSION_RECORD, 'collapsed').onChange(render));
  releases.push(session.tracks.onChange(watchTracks));
  releases.push(session.context.selectionTracks.onChange(render));
  releases.push(session.context.lastSelectedTrack.onChange(render));
  watchTracks();
}

function setAllCollapsed(collapsed) {
  for (const id of pads.keys()) setCollapsed(id, collapsed);
}

async function connect() {
  sessionPad = wirePad($('session'), SESSION);
  for (;;) {
    try {
      // Inside LUNA the page URL carries ?port=; in a browser this falls back to LUNA on
      // localhost.
      luna = await Luna.connect();
      break;
    } catch (e) {
      setStatus(e instanceof Luna.NotRunning ? 'Waiting for LUNA…' : e.message);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  // LUNA's standard undo, redo, play and record keys for keys this page does not handle.
  // Keys typed into a note are left to the note.
  Luna.bindShortcuts(luna);
  await luna.sessions.ready();
  luna.sessions.focused.onChange(bindSession);
  luna.sessions.items.onChange(bindSession);
  luna.status.onChange(() => {
    if (luna.status.value === 'disconnected') {
      setStatus('Reconnecting…');
      render();
    } else if (luna.status.value === 'connected' && !sessionLoaded) {
      bindSession();
    }
  });
  $('collapse-all').onclick = () => setAllCollapsed(true);
  $('expand-all').onclick = () => setAllCollapsed(false);
  // LUNA removes the page when the session closes: save whatever is still being typed.
  window.addEventListener('pagehide', saveAllNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveAllNow();
  });
  window.addEventListener('resize', () => {
    for (const pad of [sessionPad, ...pads.values()]) if (!pad.el.classList.contains('collapsed')) fitHeight(pad.textarea);
  });
  await bindSession();
}

connect();
