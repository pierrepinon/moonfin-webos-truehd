// TrueHD on webOS is offered when the set's own media engine answers for it, the way DTS is decided, with
// the Luna services stubbed:
//   node --conditions=browser src/platform/webos/truehdSupport.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const STUBS = {
  'LS2Request.js': `export default class LS2Request {
      send({ service, onSuccess }) {
        onSuccess(service === 'luna://com.webos.settingsservice' ? { settings: globalThis.__sound } : {})
      }
    }`,
  'lunaDeviceInfo.js': `export default (cb) => cb({ modelName: 'OLED65C4AUA', sdkVersion: '10.3.1', version: '10.3.1', uhd: true })`,
  serverLogger: `export default { playback() {} }`,
  videoRange: `export const videoRangeTypeOf = (s) => s?.VideoRangeType`,
}
const stubFor = (spec) => Object.keys(STUBS).find((k) => spec.endsWith(k))
registerHooks({
  resolve(spec, ctx, next) {
    const stub = stubFor(spec)
    if (stub) return { url: `stub:${stub}`, shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.startsWith('stub:')) return { format: 'module', shortCircuit: true, source: STUBS[url.slice(5)] }
    return next(url, ctx)
  },
})

// What the media engine answers for the TrueHD types a decoder makes it aware of, and nothing else.
let engineAnswer = ''
globalThis.window = { localStorage: { getItem: () => null } }
globalThis.document = {
  createElement: () => ({ canPlayType: (type) => (/truehd|mlp/i.test(type) ? engineAnswer : '') })
}
const { canPlayTruehd, clearCapabilitiesCache, getDeviceCapabilities, getJellyfinDeviceProfile } =
  await import('./deviceProfile.js')
const { isAudioStreamPlayable } = await import('./video.js')

const mkvAudio = async (options = {}) =>
  (await getJellyfinDeviceProfile(options)).DirectPlayProfiles.filter((p) => p.Container === 'mkv').flatMap((p) => p.AudioCodec.split(','))
const truehd = { Codec: 'truehd' }
const reread = async () => {
  clearCapabilitiesCache()
  return getDeviceCapabilities()
}

// A stock set, sound to a receiver over eARC: LG ships no TrueHD decoder, so no TrueHD.
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'passThrough' }
engineAnswer = ''
assert.equal(canPlayTruehd(), false)
assert.equal((await reread()).truehd, false)
assert.ok(!(await mkvAudio()).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await reread()), false)

// A set patched with dts_restore_plus answers: offered in MKV, and the track counts as one the TV plays.
engineAnswer = 'probably'
assert.equal(canPlayTruehd(), true)
assert.equal((await reread()).truehd, true)
assert.ok((await mkvAudio()).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await reread()), true)
// MKV only: a TS file's TrueHD track still counts as unplayable, so a compatible second track is picked.
assert.equal(isAudioStreamPlayable(truehd, await reread(), {}, 'mkv'), true)
assert.equal(isAudioStreamPlayable(truehd, await reread(), {}, 'ts'), false)
// Jellyfin sends MP4 as a list, and DTS in it still counts as playable on a set that takes DTS in MP4.
assert.equal(isAudioStreamPlayable({ Codec: 'dts' }, { dts: { mp4: true } }, {}, 'mov,mp4,m4a,3gp,3g2,mj2'), true)

// Passthrough switched off in Moonfin's own settings takes it away again.
const off = { passthroughSettings: { passthroughEnabled: false } }
assert.ok(!(await mkvAudio(off)).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await reread(), { passthroughEnabled: false }), false)

// TrueHD Passthrough switched off takes it away too.
const noTruehd = { passthroughSettings: { truehdPassthrough: false } }
assert.ok(!(await mkvAudio(noTruehd)).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await reread(), { truehdPassthrough: false }), false)

// The sound path doesn't decide: a PCM output still leaves TrueHD in the profile the server reads, because
// the set decodes the track itself instead of bitstreaming it.
globalThis.__sound = { soundOutput: 'external_arc', soundOutputDigital: 'pcm' }
assert.equal((await reread()).truehd, true)
assert.ok((await mkvAudio()).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await reread()), true)
// Speaker output neither, which is what a patched set without a receiver does.
globalThis.__sound = { soundOutput: 'tv_speaker', soundOutputDigital: 'pcm' }
assert.equal((await reread()).truehd, true)
assert.ok((await mkvAudio()).includes('truehd'))
assert.equal(isAudioStreamPlayable(truehd, await reread()), true)

console.log('truehdSupport ok')
