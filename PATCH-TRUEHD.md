# TrueHD on a patched LG TV: personal build of Moonfin

This repository is a **personal build**, not an official Moonfin release: it is a fork of
[Moonfin for Smart-TVs](https://github.com/Moonfin-Client/Smart-TV) (MPL-2.0, upstream untouched apart
from the single commit described here) whose webOS client announces Dolby TrueHD when the TV itself
says it has the decoder, the way DTS is already decided. There is no setting to turn on.

## Why

Upstream Moonfin hardwires `truehd: false` for webOS, which is right for a stock LG set: LG removed
the decoder, its player skips a TrueHD track and plays another one from the file instead (#668), and
it only ever sends TrueHD out over eARC from an HDMI *input*, never from an app. Upstream's answer is
an opt-in (**Settings ▸ Audio ▸ Experimental TrueHD Attempt**) that also needs the sound path to be
bitstreaming over ARC/eARC.

On a TV rooted and patched with [dts_restore_plus](https://github.com/josippapez/dts_restore_plus)
(the **DTS Enabler** app), that is no longer true: LG's TrueHD/MLP decoder is restored, TrueHD plays
on the set's own speakers, and on the tested eARC sink builds the track is bitstreamed to the
receiver untouched. Nothing has to be switched on, and a patched set with no receiver still works.

DTS is not affected: Moonfin already reads `tv.model.edidType`, which DTS Enabler rewrites to
`TrueHD+dts`, so DTS tracks show up on a patched TV.

## How

`tv.model.edidType` can't answer for TrueHD the way it does for DTS: plenty of stock sets already
report `TrueHD+dts` with no TrueHD decoder behind it. So the fork asks the same thing the DTS path asks
when the config key is missing — the set's media engine, through `canPlayType`:

```js
const TRUEHD_TYPES = [
	'audio/mp4; codecs="mlpa"',   // the MP4 sample entry
	'video/mp4; codecs="mlpa"',
	'audio/x-truehd',             // the GStreamer caps names
	'audio/x-mlp'
];
export const canPlayTruehd = () => { ...video.canPlayType(type)... };
```

A stock LG set has no TrueHD decoder registered and answers nothing, so nothing changes for it. The
dts_restore_plus patch puts `avdec_truehd`/`avdec_mlp` back and adds `TRUEHD` and `MLP` to
`/etc/umediaserver/device_codec_capability_config.json`, which is where the media stack takes its
answers from: the probe then says yes, and `truehd: true` reaches the device profile.

The TV, not Moonfin, decides between decoding TrueHD to the speakers and bitstreaming it to the
receiver, so the sound path no longer gates TrueHD: once the probe has found the decoder, the set does
whatever its own settings say. Moonfin's own switch still applies — **Passthrough ▸ Disabled** (or
Downmix to Stereo) withdraws every bitstream codec, TrueHD included; the per-codec TrueHD Passthrough
row is not shown on webOS, so there is nothing else to turn off. The probe runs once per device profile
— the normal capabilities cache — so it costs nothing per playback.

## What the commit changes

| File | Change |
|---|---|
| `src/platform/webos/deviceProfile.js` | `canPlayTruehd()` probes the four types above next to `canPlayDts()`; `caps.truehd` follows the answer, and `applyAudioOutputPath` no longer requires a receiver or the opt-in. `isExperimentalTruehdEnabled` is gone |
| `src/platform/webos/truehdSupport.check.mjs` | replaces `truehdOptIn.check.mjs`: silent engine, answering engine, passthrough off, PCM output, speaker output |
| `src/pages/Settings/settingsSchema.js` | the Experimental TrueHD Attempt row goes back to Tizen only |
| `src/state/settings.js` | the comment on the localStorage mirror says only Tizen reads it |
| `scripts/package.mjs` | the fork's release ipk is named `Moonfin_TrueHD_webOS_v<version>.ipk`, so `out/` matches the manifests below |
| `package.json` | 3.1.3 |
| `PATCH-TRUEHD.md`, `README.md`, `org.moonfin.webos.manifest.json`, `docs/` | the fork's own Homebrew Channel entry, which upstream does not carry |

Tizen, Xbox, Vega and Roku are untouched.

Two things worth knowing:

- The whole safety of a stock set rests on its media engine answering nothing for those four types. The
  two `mlpa` probes name a codec the stock stack has no decoder for, but `audio/x-truehd` and
  `audio/x-mlp` are bare type strings: a firmware that merely *registers* them without a usable decoder
  would flip the probe and bring #668 back. If a stock LG set ever starts skipping TrueHD tracks, that
  is where to look, and the fix is to drop those two entries.
- The answer is cached for the life of the app, so enabling or disabling DTS Enabler needs a Moonfin
  restart, not just a new playback.

## Install

Requires the **Homebrew Channel** on the TV (rooted LG set, webOS 3 or later).

1. Homebrew Channel ▸ Settings ▸ **Add repository**, and paste:

   ```
   https://pierrepinon.github.io/moonfin-webos-truehd/apps.json
   ```

2. Install **Moonfin (TrueHD)** from the list. It carries the official app id `org.moonfin.webos`, so
   it installs **over** your Moonfin and keeps its login, servers and settings — nothing to sign in
   again.
3. Make sure [DTS Enabler](https://github.com/josippapez/dts_restore_plus) is enabled — without it the
   set has no TrueHD decoder — then restart Moonfin and play the file again. Nothing else to switch on:
   the answer is cached for the life of the app, so a set patched while Moonfin was running is only seen
   after a restart. **Settings ▸ About ▸ About ▸ Capabilities** then lists TrueHD in *Audio Codecs*.

## Build it yourself

```sh
npm ci                                     # needs Node 20+ and the webOS CLI
npm run check                              # the probe's check file, with the rest
npm run package:webos                      # id org.moonfin.webos, installs over the official app
MOONFIN_FLAVOR=test npm run package:webos  # id org.moonfin.solidtv, side by side instead
```

`ares-package` comes from `npm install -g @webos-tools/cli`. The `.ipk` lands in `out/`.

## Releasing

`org.moonfin.webos.manifest.json` and `docs/apps.json` are the Homebrew Channel's entry, and both carry
release facts (`ipkUrl`, `ipkSize`, `ipkHash`). `manifestUrl` points at
`releases/latest/download/org.moonfin.webos.manifest.json`, so the ipk asset has to be named exactly what
`ipkUrl` says.

1. `npm run package:webos`, which writes `out/Moonfin_TrueHD_webOS_v3.1.3.ipk` and an
   `out/org.moonfin.webos.manifest.json` carrying that build's `ipkSize` and sha256.
2. Copy `ipkSize`/`ipkHash` from the generated manifest into both files here, keeping this fork's
   `title`, `appDescription`, `sourceUrl` and `ipkUrl` (the generated one carries upstream's).
3. Upload the `.ipk` under that exact name, plus the refreshed
   `org.moonfin.webos.manifest.json`, as the release assets.

The committed placeholders (`ipkSize: 0`, empty `sha256`) fail closed: the Homebrew Channel refuses the
download rather than installing a mismatched build.

## Uninstall

Install the official Moonfin again over this build (or Homebrew Channel ▸ installed apps ▸
**Moonfin** ▸ Uninstall). Nothing else is touched: no TV firmware file, and no setting to clean up.

## Credits

All of Moonfin is the work of the [Moonfin project](https://github.com/Moonfin-Client/Smart-TV); this
fork only adds the probe above, in one commit on top of upstream. File bugs about Moonfin itself
upstream, and about the LG decoder restore in
[josippapez/dts_restore_plus](https://github.com/josippapez/dts_restore_plus). Licensed MPL-2.0, like
upstream.
