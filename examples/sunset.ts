import { rgb, run, Spring, type RGBAImage } from 'tuirndr';

// One symbol per pixel. Compile the RGBA data just once.
const sails = [
  '      |      ',
  '     /|      ',
  '    //| .    ',
  '   ///| ..   ',
  '  ////| ...  ',
  ' /////| .... ',
  '      |      ',
  '#############',
  ' ##########  ',
  '  ~~~~~~~~~  ',
];
const colors: Record<string, number[]> = {
  '|': [38, 26, 65, 255], '#': [22, 18, 54, 255], '~': [10, 9, 41, 110],
  '/': [255, 230, 175, 245], '.': [242, 137, 105, 240], ' ': [0, 0, 0, 0],
};
const boat: RGBAImage = {
  width: sails[0].length, height: sails.length,
  data: new Uint8Array([...sails.join('')].flatMap(symbol => colors[symbol])),
};

const position = new Spring(0.64, 1.5);
const size = new Spring(0.16);
let width = 1;
let time = 0;
let paused = false;

run({
  fps: 24,
  tick(ms) {
    position.update(ms);
    size.update(ms);
    if (!paused) time += ms / 1000;
  },
  draw(c) {
    width = c.width;
    const height = (c.height - 1) * 2;
    const horizon = Math.floor(height * 0.62);
    const radius = Math.max(1, Math.min(height, c.width) * size.value);
    const sun = c.width * position.value;
    c.shader(0, 0, c.width, c.height - 1, (x, y, t) => {
      const dx = (x - sun) / radius;
      const dy = (y - horizon) / radius;
      if (y < horizon) {
        const altitude = 1 - y / horizon;
        const glow = Math.exp(-0.6 * (dx * dx + dy * dy));
        const ridge = 0.23 + 0.13 * Math.sin(x * 0.16) + 0.06 * Math.sin(x * 0.51);
        if (-dy < ridge) return 0x241e46;
        if (dx * dx + (dy + 0.85) ** 2 < 1) return rgb(1, 0.98 + dy * -0.03, 0.5 - dy * 0.22);
        return rgb(1.1 - altitude + glow, 0.18 + 0.52 * (1 - altitude) ** 4 + glow * 0.3,
          0.4 + 0.35 * Math.sin(altitude * 3));
      }
      // Short streaks of reflected sunlight break apart toward the foreground.
      const wave = Math.sin(y * 7 + t * 2 + Math.sin(x / 4 + y * 3 - t));
      const light = Math.exp(-((dx + wave * dy * 0.35) ** 2) * 2) * (0.6 + wave * 0.5);
      const haze = 0.38 * Math.exp(-dy) + 0.08 * wave;
      return rgb(0.12 + haze + light, 0.09 + 0.45 * haze + light * 0.65, 0.28 + haze * 0.6);
    }, time);
    if (height >= 18 && c.width >= 24) {
      const x = c.width * (0.25 + 0.07 * Math.sin(time / 4));
      c.image(x - 6, Math.floor(height * 0.39) - 4, 13, 5, boat);
    }
    const help = c.width >= 65 ? 'SUNSET    Drag or < > Move    Wheel Size    Space Pause    Q Quit' : 'Drag / arrows    Q Quit';
    c.center(c.height - 1, help, { fg: '#ffd697' });
  },
  mouse({ action, button, x }) {
    if (button === 'left' && (action === 'down' || action === 'drag')) {
      position.to(Math.min(1, (x + 0.5) / width));
    }
    if (button === 'wheelUp') size.to(Math.min(0.27, size.target + 0.02));
    if (button === 'wheelDown') size.to(Math.max(0.06, size.target - 0.02));
  },
  key({ name }, app) {
    if (name === 'left') position.to(Math.max(0, position.target - 0.1));
    if (name === 'right') position.to(Math.min(1, position.target + 0.1));
    if (name === 'space') paused = !paused;
    if (name === 'q' || name === 'escape') app.stop();
  },
});
