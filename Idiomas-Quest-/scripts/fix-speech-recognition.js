
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const root = process.cwd();
const webDir = path.join(root, 'www');
const htmlPath = path.join(webDir, 'index.html');
const bundlePath = path.join(webDir, 'iq-native-speech.js');

const entry = String.raw`
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

function errorCode(error) {
  const message = String(
    error && (error.message || error.code) || error || ''
  ).toLowerCase();

  if (/permission|denied|not.?allowed|not authorized/.test(message)) {
    return 'not-allowed';
  }

  if (/network|internet|service unavailable/.test(message)) {
    return 'network';
  }

  if (/no speech|no match|empty result/.test(message)) {
    return 'no-speech';
  }

  return 'audio-capture';
}

class IdiomasQuestNativeSpeechRecognition {
  constructor() {
    this.lang = 'en-US';
    this.continuous = false;
    this.interimResults = false;
    this.maxAlternatives = 3;

    this.onstart = null;
    this.onresult = null;
    this.onerror = null;
    this.onend = null;
    this.onnomatch = null;

    this._running = false;
    this._stopRequested = false;
    this._ended = false;
  }

  start() {
    if (this._running) return;

    this._running = true;
    this._stopRequested = false;
    this._ended = false;

    Promise.resolve().then(async () => {
      try {
        if (typeof this.onstart === 'function') {
          this.onstart({ type: 'start' });
        }

        const permission =
          await SpeechRecognition.checkPermissions();

        if (this._stopRequested) return;

        if (
          !permission ||
          permission.speechRecognition !== 'granted'
        ) {
          const requested =
            await SpeechRecognition.requestPermissions();

          if (
            !requested ||
            requested.speechRecognition !== 'granted'
          ) {
            throw new Error('Microphone permission denied');
          }
        }

        if (this._stopRequested) return;

        const availability =
          await SpeechRecognition.available();

        if (!availability || !availability.available) {
          throw new Error(
            'Speech recognition service unavailable'
          );
        }

        if (this._stopRequested) return;

        const response = await SpeechRecognition.start({
          language: this.lang || 'en-US',
          maxResults: Math.max(
            1,
            Math.min(5, Number(this.maxAlternatives) || 3)
          ),
          popup: true,
          partialResults: false,
          prompt: 'Fale a frase para continuar'
        });

        if (this._stopRequested) return;

        const matches = Array.from(
          new Set(
            (response && response.matches || [])
              .map(value => String(value || '').trim())
              .filter(Boolean)
          )
        );

        if (!matches.length) {
          if (typeof this.onnomatch === 'function') {
            this.onnomatch({ type: 'nomatch' });
          }
          return;
        }

        const alternatives = matches.map(transcript => ({
          transcript,
          confidence: 0.9
        }));

        alternatives.isFinal = true;

        const results = [alternatives];
        results.item = index => results[index];

        if (typeof this.onresult === 'function') {
          this.onresult({
            results,
            resultIndex: 0
          });
        }

      } catch (error) {
        if (
          !this._stopRequested &&
          typeof this.onerror === 'function'
        ) {
          this.onerror({
            error: errorCode(error),
            message: String(
              error && error.message || error || ''
            )
          });
        }

      } finally {
        this._running = false;

        if (!this._ended) {
          this._ended = true;

          if (typeof this.onend === 'function') {
            this.onend({ type: 'end' });
          }
        }
      }
    });
  }

  stop() {
    this._stopRequested = true;

    if (this._running) {
      SpeechRecognition.stop().catch(() => {});
    }
  }

  abort() {
    this.stop();
  }
}

if (
  Capacitor.isNativePlatform() &&
  !window.SpeechRecognition &&
  !window.webkitSpeechRecognition
) {
  window.SpeechRecognition =
    IdiomasQuestNativeSpeechRecognition;

  window.webkitSpeechRecognition =
    IdiomasQuestNativeSpeechRecognition;

  window.IQNativeSpeechRecognitionReady = true;
}
`;

async function main() {
  if (!fs.existsSync(htmlPath)) {
    throw new Error(
      'Não encontrei www/index.html.'
    );
  }

  await esbuild.build({
    stdin: {
      contents: entry,
      resolveDir: root,
      sourcefile: 'iq-native-speech-entry.js',
      loader: 'js'
    },
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: ['es2020'],
    minify: true,
    outfile: bundlePath
  });

  let html = fs.readFileSync(htmlPath, 'utf8');

  const scriptTag =
    '<script src="iq-native-speech.js"></script>\n';

  if (!html.includes('iq-native-speech.js')) {
    const firstScript = /<script(?:\s[^>]*)?>/i.exec(html);

    if (!firstScript) {
      throw new Error(
        'Não encontrei a primeira tag script.'
      );
    }

    html =
      html.slice(0, firstScript.index) +
      scriptTag +
      html.slice(firstScript.index);

    fs.writeFileSync(htmlPath, html, 'utf8');
  }

  console.log(
    'Reconhecimento de voz nativo preparado.'
  );
}

main().catch(error => {
  console.error(
    'Falha ao preparar o reconhecimento de voz:',
    error
  );

  process.exitCode = 1;
});
