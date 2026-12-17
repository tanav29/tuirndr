import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Canvas, Renderer, type Controls, type MouseEvent } from 'tuirndr';
import { dashboard } from '../examples/dashboard/app.ts';
import { telemetry } from '../examples/dashboard/model.ts';

function fixture() {
  const app = dashboard();
  let stopped = false;
  const controls: Controls = { redraw() {}, stop() { stopped = true; } };
  return {
    draw(columns = 187, rows = 41) {
      const canvas = new Canvas(columns, rows);
      app.draw(canvas);
      return canvas;
    },
    move(x: number, y: number, action: MouseEvent['action'] = 'move') {
      app.mouse!({ x, y, action, button: action === 'down' ? 'left' : 'none',
        ctrl: false, shift: false, meta: false }, controls);
    },
    key(name: string, shift = false) {
      app.key!({ name, text: '', ctrl: false, shift, meta: false }, controls);
    },
    tick(ms: number) { app.tick!(ms, controls); },
    get stopped() { return stopped; },
  };
}

test('large dashboard draws all panels, pixel digits, curves and both hover readouts', () => {
  const app = fixture();
  const canvas = app.draw();
  // Flat spaces between labels are pairs of equal-color pixels.
  const text = canvas.toString().replaceAll('▀', ' ');
  for (const label of ['Requests req/s', 'Cache hit rate', 'p99 latency', 'Error rate', 'Live requests',
    'Edge requests', 'Hit rate', 'Requests by hour', 'Regions', 'Deployments', 'Building', 'Ready']) {
    assert.ok(text.includes(label), label);
  }
  assert.match(text, /[▁-█]/);
  assert.doesNotMatch(text, /\?|NaN|undefined/);
  assert.ok(canvas.snapshot().slice(5 * canvas.width, 6 * canvas.width).some(cell => cell.pixel === 0xffffff));
  app.move(10, 18);
  assert.match(app.draw().toString(), /Hit rate +\d+\.\d%/);
  app.move(135, 17);
  const heat = app.draw().toString();
  assert.match(heat, /Wed 00:00 · \d\.\dM/);
  assert.doesNotMatch(heat, /Hit rate/);
  app.move(179, 25);
  assert.match(app.draw().toString(), /less.*more/);
});

test('small and resized terminals keep panels and readouts inside their bounds', () => {
  const app = fixture();
  assert.match(app.draw(39, 20).toString(), /Resize to 40x21/);
  app.draw(1, 1);
  app.move(21, 13);
  assert.match(app.draw(40, 21).toString(), /req\/s +\d+\.\d% hits/);
  const small = app.draw(80, 24).toString();
  assert.match(small, /Cache hit rate/);
  assert.doesNotMatch(small, /Deployments|Live requests|Requests by hour|Regions/);
  for (const [w, h] of [[60, 30], [110, 34], [150, 36], [180, 44], [1200, 45]]) {
    const text = app.draw(w, h).toString();
    assert.match(text, /Edge requests/);
    assert.doesNotMatch(text, /NaN|undefined|\?/);
    assert.ok(text.split('\n').every(line => line.length === w));
  }
});

test('timer, pause, navigation, click and exit work without a terminal', () => {
  const app = fixture();
  const renderer = new Renderer();
  renderer.render(app.draw());
  app.tick(250);
  assert.ok(renderer.render(app.draw()));
  app.key('space');
  assert.match(app.draw().toString(), /Paused/);
  renderer.render(app.draw());
  app.tick(250);
  assert.equal(renderer.render(app.draw()), '');
  app.key('tab');
  assert.match(app.draw().toString(), /Logs · traffic samples/);
  app.move(61, 0, 'down');
  assert.match(app.draw().toString(), /Would block/);
  app.key('tab', true);
  assert.doesNotMatch(app.draw().toString(), /Edge requests|Would block/);
  app.move(28, 0, 'down');
  app.key('space');
  app.tick(250);
  assert.match(app.draw().toString(), /All systems normal/);
  app.key('q');
  assert.ok(app.stopped);
});

test('simulation advances independently and bounds retained history', () => {
  const a = telemetry();
  const b = telemetry();
  const original = b.served;
  for (let i = 0; i < 100; i++) a.advance(1000);
  assert.ok(a.served > original);
  assert.equal(b.served, original);
  assert.equal(a.deployments.length, 10);
  assert.equal(a.ticks - b.ticks, 400);
  assert.ok(a.sample(a.requests.history, 0) > a.sample(a.hits, 0));
});
