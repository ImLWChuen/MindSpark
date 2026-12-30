/**
 * Records every fixed line learners hear with a natural neural voice (Kokoro, Apache-2.0).
 * It runs on your own computer: no account, no cost, and no text leaves the machine.
 *
 * Run it from the repository root after changing activity questions, tutorial lines or praise:
 *
 *   npm install --no-save kokoro-js ffmpeg-static
 *   npx tsx --tsconfig client/tsconfig.json client/scripts/generate-voice.mts
 *
 * Only new lines are recorded (add --all to record every line again) and unused recordings are
 * deleted. The first run downloads the
 * voice model (about 330 MB). Lines without a recording still work: the browser reads them.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listVoiceLines } from '../src/ui/learning_player/voice/voiceLines.js';
import { voiceKey } from '../src/ui/learning_player/voice/voiceKey.js';
import { PREDEFINED_ACTIVITIES } from '../../server/src/data/database_adapter/predefined/predefinedActivities.js';

const VOICE = 'af_heart';
const SPEED = 0.88;
/**
 * The voice adds a stray sound to the first word it says ("Green" comes out as "a green"), so it
 * says one of these first and the recording is cut at the pause that follows.
 */
const LEAD_INS = ['Listen...', 'Listen.', 'Listen;', 'Listen. ...'];

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '../public/voice/en');
const manifestPath = path.join(here, '../src/ui/learning_player/voice/voiceManifest.ts');
// VOICE_TOOLS lets the two tools live in another folder's node_modules
const require = createRequire(path.join(process.env.VOICE_TOOLS ?? here, 'package.json'));

/** Spell out what a voice would otherwise stumble over. The text on screen is unchanged. */
function toSpeakable(line: string): string {
  return line
    .replace(/RM\s?(\d+)(?:\.00)?/g, '$1 ringgit')
    .replace(/(\d)\s*cm\b/g, '$1 centimetres')
    .replace(/\b0(\d):(\d\d)/g, '$1:$2')
    .replace(/\bCH\b/g, 'C H')
    .replace(/\s\+\s/g, ' plus ')
    .replace(/\s=\s/g, ' equals ')
    .replace(/%/g, ' percent')
    .replace(/["“”]/g, '')
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    .trim();
}

/** Drop the lead-in: keep what follows the pause after it. Null when there is no clear pause. */
function cutLeadIn(samples: Float32Array, sampleRate: number): Float32Array | null {
  const frame = Math.round(sampleRate / 100); // 10 ms
  const isLoud = (index: number) => {
    let sum = 0;
    for (let i = index * frame; i < (index + 1) * frame; i += 1) sum += (samples[i] ?? 0) ** 2;
    return Math.sqrt(sum / frame) > 0.012;
  };
  const frames = Math.floor(samples.length / frame);
  let start = 0;
  while (start < frames && !isLoud(start)) start += 1;
  let quiet = 0;
  for (let i = start; i < frames; i += 1) {
    if (!isLoud(i)) {
      quiet += 1;
      continue;
    }
    // "Listen" takes about 0.55 seconds; a pause anywhere else belongs to the line itself
    const saidFor = i - quiet - start;
    if (quiet >= 8 && saidFor >= 45 && saidFor <= 70) {
      return samples.slice((i - 5) * frame);
    }
    quiet = 0;
  }
  return null;
}

const { KokoroTTS } = await import(pathToFileURL(require.resolve('kokoro-js')).href);
const ffmpeg = require('ffmpeg-static') as string;

mkdirSync(outDir, { recursive: true });
const lines = new Map(listVoiceLines(PREDEFINED_ACTIVITIES).map((line) => [voiceKey(line), line]));
for (const file of readdirSync(outDir)) {
  if (!lines.has(path.basename(file, '.mp3'))) rmSync(path.join(outDir, file));
}
const recordAll = process.argv.includes('--all');
const missing = [...lines].filter(
  ([key]) => recordAll || !existsSync(path.join(outDir, `${key}.mp3`)),
);
console.log(`${lines.size} lines, ${missing.length} to record`);

if (missing.length > 0) {
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: 'fp32',
    device: 'cpu',
  });
  const wav = path.join(outDir, 'recording.wav');
  let done = 0;
  for (const [key, line] of missing) {
    const text = toSpeakable(line);
    const settings = { voice: VOICE, speed: SPEED };
    let audio;
    for (const leadIn of LEAD_INS) {
      const take = await tts.generate(`${leadIn} ${text}`, settings);
      const cut = cutLeadIn(take.audio, take.sampling_rate);
      if (cut) {
        take.audio = cut;
        audio = take;
        break;
      }
    }
    if (!audio) {
      console.log(`no clean cut, recorded as is: ${line}`);
      audio = await tts.generate(text, settings);
    }
    await audio.save(wav);
    // Even loudness between lines, no dead air at the ends, small files
    const filters =
      'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,loudnorm=I=-17:TP=-1.5,adelay=40:all=1,apad=pad_dur=0.12';
    execFileSync(ffmpeg, [
      ...['-y', '-loglevel', 'error', '-i', wav, '-af', filters],
      ...['-ar', '24000', '-ac', '1', '-b:a', '48k', path.join(outDir, `${key}.mp3`)],
    ]);
    done += 1;
    if (done % 50 === 0) console.log(`${done} / ${missing.length}`);
  }
  rmSync(wav, { force: true });
}

const keys = [...lines.keys()].sort();
writeFileSync(
  manifestPath,
  `// Generated by scripts/generate-voice.mts. Do not edit by hand.\n/** Lines that have a recording in public/voice/en */\nexport const VOICE_CLIP_KEYS: ReadonlySet<string> = new Set([\n${keys
    .map((key) => `  '${key}',`)
    .join('\n')}\n]);\n`,
);
console.log('done');
