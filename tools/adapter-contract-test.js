#!/usr/bin/env node
/** Verify every app's argv mapping and generated-file cleanup contract. */

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  APP_BY_ID,
  tempFilesOf,
  cleanupGeneratedFiles,
} = require('../lib/apps');
const { envKey, candidatePaths } = require('../lib/resolve');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'artcraft-adapter-test-'));
const input = path.join(root, 'input.native');
const output = path.join(root, 'output.native');
const steps = [{ id: 'probe.command', params: { value: 1 } }];

function build(app, extra = {}) {
  return APP_BY_ID.get(app).build({ steps, input, output, ...extra });
}

function hasPair(argv, flag, value) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] === value;
}

(async () => {
  // ARTCRAFT_<APP>_CLI is the documented per-app override.
  const photo = APP_BY_ID.get('photocraft');
  assert.strictEqual(envKey(photo), 'ARTCRAFT_PHOTOCRAFT_CLI');
  const oldOverride = process.env.ARTCRAFT_PHOTOCRAFT_CLI;
  process.env.ARTCRAFT_PHOTOCRAFT_CLI = input;
  try {
    assert.strictEqual(candidatePaths(photo)[0], input, 'env override is probed first');
  } finally {
    if (oldOverride === undefined) delete process.env.ARTCRAFT_PHOTOCRAFT_CLI;
    else process.env.ARTCRAFT_PHOTOCRAFT_CLI = oldOverride;
  }

  const design = build('designcraft');
  assert(hasPair(design, '--in', input));
  assert(hasPair(design, '--export', output));

  const grid = build('gridcraft');
  assert(hasPair(grid, '--in', input));
  assert(hasPair(grid, '--out', output));

  const soundFile = path.join(root, 'session.scraft');
  const soundNative = APP_BY_ID.get('soundcraft').build({ steps, input, output: soundFile });
  assert(hasPair(soundNative, '--in', input));
  assert(hasPair(soundNative, '--save', soundFile));
  const soundBounce = APP_BY_ID.get('soundcraft').build({
    steps, input, output: path.join(root, 'mix.wav'),
  });
  assert(hasPair(soundBounce, '--bounce', path.join(root, 'mix.wav')));

  const deck = build('deckcraft');
  assert(hasPair(deck, '--in', input));
  assert(hasPair(deck, '--save', output));

  const word = build('wordcraft');
  assert(hasPair(word, '--file', input));
  assert(hasPair(word, '--save', output));

  const cad = build('cadcraft');
  assert(cad.includes(input));
  assert(hasPair(cad, '--save', output));

  const effect = build('effectcraft');
  assert.deepStrictEqual(effect.slice(0, 3), ['--project', input, 'run']);
  assert(hasPair(effect, '--save-as', output));

  const film = build('filmcraft');
  assert.deepStrictEqual(film.slice(0, 3), ['--project', input, 'run']);
  assert(hasPair(film, '--save-as', output));

  const fig = build('figcraft');
  assert(hasPair(fig, '--in', input));
  assert(hasPair(fig, '--out', output));

  const texture = build('texturecraft');
  assert.strictEqual(texture[0], 'batch');

  const material = build('materialcraft');
  assert.strictEqual(material[0], 'batch');

  const pdf = build('pdfcraft');
  assert.deepStrictEqual(pdf.slice(0, 2), ['run', '--script']);
  assert(pdf.includes('--report'));
  const pdfScript = tempFilesOf(pdf)[0];
  assert(pdfScript, 'PdfCraft script is marked as generated');
  const pdfSteps = JSON.parse(fs.readFileSync(pdfScript, 'utf8'));
  assert.deepStrictEqual(pdfSteps, [{ tool: 'probe.command', args: { value: 1 } }]);

  // AniCraft takes the document first and a script of {cmd, params}.
  const anicraft = build('anicraft');
  assert.deepStrictEqual(anicraft.slice(0, 2), ['run', input]);
  assert(hasPair(anicraft, '--save', output));
  const anicraftScript = tempFilesOf(anicraft)[0];
  assert(anicraftScript, 'AniCraft script is marked as generated');
  assert.deepStrictEqual(
    JSON.parse(fs.readFileSync(anicraftScript, 'utf8')),
    [{ cmd: 'probe.command', params: { value: 1 } }]
  );
  const anicraftSample = APP_BY_ID.get('anicraft').build({ steps });
  assert.strictEqual(anicraftSample[1], '--sample', 'AniCraft falls back to the sample animation');

  // MailCraft speaks the --cmd 'id={json}' form and needs --print for results.
  const mail = build('mailcraft');
  assert(hasPair(mail, '--file', input));
  assert(hasPair(mail, '--cmd', 'probe.command={"value":1}'));
  assert(hasPair(mail, '--save', output));
  assert(mail.includes('--print'), 'MailCraft writes results to stdout only with --print');
  const mailSample = APP_BY_ID.get('mailcraft').build({ steps });
  assert(mailSample.includes('--sample'), 'MailCraft falls back to the sample mailbox');

  // SolidCraft takes a script of {command, params}; .sc saves, other formats export.
  const solid = build('solidcraft');
  assert.strictEqual(solid[0], 'run');
  assert(hasPair(solid, '--in', input));
  assert(hasPair(solid, '--out', output));
  const solidScript = tempFilesOf(solid)[0];
  assert(solidScript, 'SolidCraft script is marked as generated');
  assert.deepStrictEqual(
    JSON.parse(fs.readFileSync(solidScript, 'utf8')),
    [{ command: 'probe.command', params: { value: 1 } }]
  );
  const solidNative = APP_BY_ID.get('solidcraft').build({
    steps, output: path.join(root, 'part.sc'),
  });
  assert(hasPair(solidNative, '--save', path.join(root, 'part.sc')));

  // StencilCraft takes repeatable --command JSON objects and requires an input
  // document plus an output export path.
  const stencil = build('stencilcraft');
  assert.deepStrictEqual(stencil.slice(0, 3), ['run', '--in', input]);
  assert(hasPair(stencil, '--export', output));
  const stencilCmdIndex = stencil.indexOf('--command');
  assert(stencilCmdIndex >= 0, 'StencilCraft passes each step as a --command JSON object');
  assert.deepStrictEqual(
    JSON.parse(stencil[stencilCmdIndex + 1]),
    { command: 'probe.command', params: { value: 1 } }
  );
  assert.throws(
    () => APP_BY_ID.get('stencilcraft').build({ steps, output }),
    /input document/,
    'StencilCraft requires an input document'
  );
  assert.throws(
    () => APP_BY_ID.get('stencilcraft').build({ steps, input }),
    /output export/,
    'StencilCraft requires an output export path'
  );

  // Craft Anything has no run form: every tool is its own subcommand.
  assert.throws(
    () => APP_BY_ID.get('craft-anything').build({ steps }),
    /artcraft_cli/,
    'Craft Anything must point at the escape hatch instead of building argv'
  );

  const generated = [design, grid, soundNative, soundBounce, deck, word, cad,
    effect, film, fig, texture, material, pdf, anicraft, anicraftSample, solid,
    solidNative].flatMap(tempFilesOf);
  assert(generated.length >= 5, 'script-style apps expose their generated files');

  const userFile = path.join(root, 'do-not-delete.json');
  fs.writeFileSync(userFile, '{"user":true}');
  const figWithUserOutput = APP_BY_ID.get('figcraft').build({ steps, input, output: userFile });
  cleanupGeneratedFiles(figWithUserOutput);
  assert(fs.existsSync(userFile), 'cleanup must not delete arbitrary JSON files');

  for (const argv of [design, grid, soundNative, soundBounce, deck, word, cad,
    effect, film, fig, texture, material, pdf, anicraft, anicraftSample, solid,
    solidNative]) cleanupGeneratedFiles(argv);
  assert(generated.every((file) => !fs.existsSync(file)), 'generated scripts are removed');
  assert(fs.existsSync(userFile), 'user-owned file survives cleanup');

  console.log('PASS adapter-contract-test');
})().catch((error) => {
  console.error(`FAIL adapter-contract-test: ${error.stack || error.message}`);
  process.exitCode = 1;
}).finally(() => {
  fs.rmSync(root, { recursive: true, force: true });
});
