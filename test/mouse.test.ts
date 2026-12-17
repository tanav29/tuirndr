import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { emitKeypressEvents } from 'node:readline';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { run, type MouseEvent } from 'tuirndr';
import { MouseDecoder, mouseOff, mouseOn } from '../src/mouse.ts';

test('every split of a mixed keyboard and mouse read preserves event order', () => {
  const bytes = Buffer.from('é\x1b[<28;12;3M\x1b[D\x1b[<0;1;1mq');
  for (let split = 1; split < bytes.length; split++) {
    const events: (string | MouseEvent)[] = [];
    const decoder = new MouseDecoder(event => events.push(event));
    emitKeypressEvents(decoder);
    decoder.on('keypress', (text, key) => events.push(key.name ?? text));
    decoder.write(bytes.subarray(0, split));
    decoder.end(bytes.subarray(split));
    assert.deepEqual(events, [
      'é',
      { action: 'down', button: 'left', x: 11, y: 2, ctrl: true, shift: true, meta: true },
      'left',
      { action: 'up', button: 'left', x: 0, y: 0, ctrl: false, shift: false, meta: false },
      'q',
    ], 'split at byte ' + split);
  }
});

test('motion, drag, wheel, invalid coordinates and incomplete reports', () => {
  const events: string[] = [];
  const decoder = new MouseDecoder(e => events.push(e.action + ' ' + e.button));
  decoder.on('data', bytes => events.push(bytes.toString()));
  decoder.write('\x1b[<35;1;1M\x1b[<34;1;1M\x1b[<64;3;7M\x1b[<65;1;1M');
  decoder.write('\x1b[<0;0;1M\x1b[<128;2;1M');
  decoder.end('x\x1b[<0;2;');
  assert.deepEqual(events, ['move none', 'drag right', 'wheel wheelUp', 'wheel wheelDown', 'x']);
});

test('a lone Escape still reaches the keyboard decoder', async () => {
  const decoder = new MouseDecoder(() => assert.fail());
  const key = new Promise<string>(resolve => decoder.once('data', bytes => resolve(bytes.toString())));
  decoder.write('\x1b');
  assert.equal(await key, '\x1b');
  decoder.destroy();
});

test('run enables tracking only on request and restores the terminal on stop', () => {
  const input = Object.assign(new PassThrough(), {
    isTTY: true, isRaw: false, setRawMode(value: boolean) { this.isRaw = value; },
  });
  const output = Object.assign(new PassThrough(), { isTTY: true, columns: 20, rows: 5 });
  const stdin = Object.getOwnPropertyDescriptor(process, 'stdin')!;
  const stdout = Object.getOwnPropertyDescriptor(process, 'stdout')!;
  let written = '';
  output.on('data', bytes => { written += bytes; });
  try {
    Object.defineProperty(process, 'stdin', { value: input, configurable: true });
    Object.defineProperty(process, 'stdout', { value: output, configurable: true });
    run({ draw() {} }).stop();
    assert.ok(!written.includes(mouseOn) && !written.includes(mouseOff));
    const events: string[] = [];
    const app = run({
      draw() {},
      mouse(event, controls) { events.push(event.action); controls.stop(); },
      key(key) { events.push(key.name); },
    });
    try {
      assert.ok(written.endsWith(mouseOn));
      input.write('a\x1b[<0;2;1Mb');
      assert.deepEqual(events, ['a', 'down']);
      assert.ok(written.includes(mouseOff));
      assert.equal(input.isRaw, false);
    } finally {
      app.stop();
    }
  } finally {
    Object.defineProperty(process, 'stdin', stdin);
    Object.defineProperty(process, 'stdout', stdout);
  }
});

test('run coalesces redraws under output pressure and removes pending drain handlers', async () => {
  const input = Object.assign(new PassThrough(), {
    isTTY: true, isRaw: false, setRawMode(value: boolean) { this.isRaw = value; },
  });
  const output = Object.assign(new PassThrough(), { isTTY: true, columns: 20, rows: 5 });
  let blocked = true;
  Object.defineProperty(output, 'writableNeedDrain', { get: () => blocked });
  const stdin = Object.getOwnPropertyDescriptor(process, 'stdin')!;
  const stdout = Object.getOwnPropertyDescriptor(process, 'stdout')!;
  const widths: number[] = [];
  try {
    Object.defineProperty(process, 'stdin', { value: input, configurable: true });
    Object.defineProperty(process, 'stdout', { value: output, configurable: true });
    const app = run({ draw(c) { widths.push(c.width); } });
    try {
      await nextTurn();
      app.redraw();
      output.columns = 42;
      output.emit('resize');
      await nextTurn();
      assert.deepEqual(widths, []);
      assert.equal(output.listenerCount('drain'), 1);
      blocked = false;
      output.emit('drain');
      await nextTurn();
      assert.deepEqual(widths, [42]);
      blocked = true;
      app.redraw();
      await nextTurn();
      assert.equal(output.listenerCount('drain'), 1);
    } finally {
      app.stop();
    }
    assert.equal(output.listenerCount('drain'), 0);
  } finally {
    Object.defineProperty(process, 'stdin', stdin);
    Object.defineProperty(process, 'stdout', stdout);
  }
});
