// Short synthesized cues keep the entire soundtrack available offline.
let context, bus, enabled = true;
const key = 'polynesianRunnerSound';
const buttons = document.querySelectorAll('.sound');
const AudioEngine = window.AudioContext || window.webkitAudioContext;
try { enabled = localStorage.getItem(key) !== 'off'; } catch { /* Session only. */ }

function displaySound() {
    for (const button of buttons) {
        button.hidden = !AudioEngine;
        button.setAttribute('aria-pressed', String(enabled));
        button.title = enabled ? 'Mute sound' : 'Turn on sound';
        button.querySelector('use').setAttribute('href', enabled ? '#speaker' : '#silent');
    }
}
displaySound();

export function unlockAudio() {
    if (!enabled || !AudioEngine) return;
    try {
        if (!context) {
            context = new AudioEngine();
            bus = context.createGain();
            bus.gain.value = .32;
            bus.connect(context.destination);
        }
        if (context.state !== 'running') context.resume().catch(() => {});
    } catch { /* The game can run without audio. */ }
}

function note(hz, endHz, duration, volume, delay = 0, type = 'sine') {
    const t = context.currentTime + delay;
    const tone = context.createOscillator(), envelope = context.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(hz, t);
    tone.frequency.exponentialRampToValueAtTime(endHz, t + duration);
    envelope.gain.setValueAtTime(0, t);
    envelope.gain.linearRampToValueAtTime(volume, t + .008);
    envelope.gain.exponentialRampToValueAtTime(.0001, t + duration);
    tone.connect(envelope).connect(bus);
    tone.start(t);
    tone.stop(t + duration);
}

const scale = [659, 784, 880, 988, 1175];
export function sound(event, count = 1) {
    if (!enabled || !bus) return;
    switch (event) {
        case 'gem': {
            const pitch = scale[(count - 1) % scale.length];
            note(pitch, pitch, .27, .34);
            note(pitch * 2, pitch * 2, .18, .14, .035);
            if (count % 5 === 0) note(1568, 1568, .4, .24, .085);
            break;
        }
        case 'jump': note(235 * count, 650 * count, .28, .23, 0, 'triangle'); break;
        case 'land': note(125, 44, .14, .32, 0, 'triangle'); break;
        case 'slide': note(245, 60, .34, .25, 0, 'triangle'); break;
        case 'turn': note(390, 680, .15, .2); note(780, 780, .16, .18, .08); break;
        case 'zip': note(125, 690, .59, .21, 0, 'triangle'); break;
        case 'hit': note(160, 35, .5, .63, 0, 'triangle'); note(80, 30, .34, .5); break;
        case 'splash':
            for(let i=0;i<8;i++) note(210+i*56, 390+i*73, .18, .12, .035*i);
            break;
        case 'end': [392,330,247].forEach((f,i) => note(f, f, .52, .28, i*.15, 'triangle')); break;
        case 'arch': [523,659,784,1047].forEach((f,i) => note(f, f, .48, .32, i*.11)); break;
        case 'start': [392,523,784].forEach((f,i) => note(f, f, .28, .28, i*.07, 'triangle')); break;
        case 'select': note(510, 400, .12, .25); break;
    }
}

for (const button of buttons) button.addEventListener('click', () => {
    enabled = !enabled;
    unlockAudio();
    if (bus) bus.gain.value = enabled ? .32 : 0;
    sound('select');
    displaySound();
    try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch { /* Session only. */ }
});
