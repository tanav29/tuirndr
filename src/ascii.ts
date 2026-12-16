/** Single-cell edges and corners used by Canvas.box. */
export interface Border {
  horizontal: string;
  vertical: string;
  topLeft: string;
  topRight: string;
  bottomLeft: string;
  bottomRight: string;
}

const single = {
  horizontal: '-', vertical: '|',
  topLeft: '+', topRight: '+', bottomLeft: '+', bottomRight: '+',
} as const;

/** Printable ASCII for panels, menus, status indicators and animations. */
export const ascii = {
  borders: {
    single,
    double: { ...single, horizontal: '=' },
    rounded: {
      horizontal: '-', vertical: '|',
      topLeft: '/', topRight: '\\', bottomLeft: '\\', bottomRight: '/',
    },
    dotted: {
      horizontal: '.', vertical: ':',
      topLeft: '.', topRight: '.', bottomLeft: "'", bottomRight: "'",
    },
  },
  arrows: { up: '^', right: '>', down: 'v', left: '<' },
  checkbox: { checked: '[x]', unchecked: '[ ]' },
  radio: { selected: '(*)', unselected: '( )' },
  bar: { filled: '#', empty: '-' },
  spinner: ['|', '/', '-', '\\'],
  shades: ' .:-=+*#%@',
} as const;
