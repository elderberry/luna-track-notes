# Track Notes

A LUNA Add On that gives every track its own note pad, and the session one of its own.

Select a track in LUNA and its note pad shows in the Track Notes window. Write what you want
to remember next time you work on that track, for example "record the spoken word passage
after the second chorus". Select several tracks and you get one pad for each.

The band at the top of the window, under the session's name, is the session's own note pad,
for what concerns the whole session: "mix is due Friday", "reference: the rough from May".
It is there whichever track is selected.

- **One note per track.** Notes belong to the track, not to a clip or a recording.
- **One note for the session.** Always at the top, under the session's name.
- **Follows the selection.** Only the selected track or tracks are shown.
- **Collapse and expand.** Click a pad's header to fold it. A folded pad shows the first line
  of its note.
- **Saved in the session.** Notes are stored in the LUNA session, so they are there the next
  time you open it and travel with the session to another computer.

## Install

Requires LUNA 3.1.2 or later.

1. Download `track-notes.lunaaddon` from the
   [latest release](https://github.com/elderberry/luna-track-notes/releases/latest).
2. Double-click the file to open it in LUNA.
3. Open a session and choose **Add Ons > Windows > Track Notes**.

## Status

Version 0.2.0 adds the session's own note pad. It is still an early release. It is tested against the SDK's mock engine (`npm test`),
but has had little use in real sessions yet. Please report problems as GitHub issues.

## Develop

The Add On is built with Universal Audio's
[LUNA Builder SDK](https://github.com/uaudio-labs/luna-builder-sdk).

| File | Purpose |
|---|---|
| `manifest.json` | What LUNA reads: id, name, window size, entry page. |
| `index.html` | The page and its styles. |
| `logic.js` | Reading and writing notes and the selection. No DOM; this is what the tests cover. |
| `main.js` | DOM wiring: connect, follow the session and the selection, render, save. |
| `vendor/luna.global.js` | The SDK as a script-tag bundle. |
| `tests/` | Vitest tests that run against `Luna.MockEngine`. LUNA is not needed. |

The tests and the `ua-builder` command come from the SDK, which is not on npm. Install the
`ua-luna-builder` plugin as its README describes, then link it into this folder as `.sdk`:

```sh
ln -s ~/.claude/plugins/cache/luna-builder-sdk/ua-luna-builder/<version> .sdk
npm install
npm test                  # against the mock engine
npx ua-builder serve      # http://localhost:8790/ ; with LUNA running it shows live data
npx ua-builder install    # link this folder into LUNA's Add Ons folder
npx ua-builder pack       # build track-notes.lunaaddon
```

Notes are kept in session storage under the context `se.strawberryhill.track-notes.tracks`,
one record per track id with the fields `text` and `collapsed`. The session's own note is the
record `session`, with the same two fields, in the context
`se.strawberryhill.track-notes.session`.

## License

Track Notes is released under the [MIT License](LICENSE).

`vendor/luna.global.js` is the LUNA Builder SDK, copyright Universal Audio, Inc., licensed
under the Apache License 2.0. See `vendor/LICENSE-luna-builder-sdk` and
`vendor/NOTICE-luna-builder-sdk`.
