import { ascii, run, type Style } from 'tuirndr';

const label: Style = { fg: '#edf6ff', bg: 'transparent' };
const accent: Style = { fg: '#6debd0', bg: 'transparent', bold: true };
let volume = 65;
let muted = false;

run({
  draw(c) {
    const x = Math.floor((c.width - 36) / 2);
    const y = Math.floor((c.height - 8) / 2);
    if (x < 0 || y < 0) {
      c.center(Math.floor(c.height / 2), 'Resize to 36x8 or Q to quit');
      return;
    }
    c.layer(x, y, 36, 8, panel => {
      const check = muted ? ascii.checkbox.checked : ascii.checkbox.unchecked;
      panel.clear({ bg: '#152237' })
        .box(0, 0, 36, 8, { ...accent, title: 'Audio', border: 'rounded' })
        .text(3, 2, 'Volume', label)
        .text(29, 2, String(volume).padStart(3) + '%', accent)
        .bar(3, 3, 30, volume / 100, { ...accent, dim: muted, empty: '.' })
        .text(3, 5, check + ' Mute', label);
      panel.fill(1, 6, 34, 1, ' ', { bg: '#203653' })
        .center(6, '< / > Adjust   M Mute   Q Quit', label);
    });
  },
  key({ name }, app) {
    if (name === 'left') volume = Math.max(0, volume - 5);
    if (name === 'right') volume = Math.min(100, volume + 5);
    if (name === 'm') muted = !muted;
    if (name === 'q' || name === 'escape') app.stop();
  },
});
