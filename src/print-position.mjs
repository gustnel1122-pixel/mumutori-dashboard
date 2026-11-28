const KEY = 'mumutori-print-position-v1';
const LIMIT = 3;
const STEP = 0.5;
const RECOMMENDED = {x: -2.5, y: -2.0};
const ZERO = {x: 0, y: 0};

function valid(value) {
  return typeof value === 'number' && Math.abs(value) <= LIMIT && Number.isInteger(value / STEP);
}

export function readPrintPosition(storage) {
  try {
    const value = JSON.parse(storage.getItem(KEY));
    if (value && valid(value.x) && valid(value.y)) return {x: value.x, y: value.y};
  } catch {
    // The current session can still use the controls when storage is disabled.
  }
  return {...RECOMMENDED};
}

export function initPrintPosition(storage, onChange) {
  const panel = document.getElementById('print-position');
  const buttons = [...panel.querySelectorAll('button[data-axis]')];
  const reset = document.getElementById('print-position-zero');
  const output = document.getElementById('print-position-value');
  const warning = document.getElementById('print-position-storage');
  let value = readPrintPosition(storage);

  function render() {
    const direction = (n, negative, positive) =>
      n === 0 ? '0.0 mm' : `${n < 0 ? negative : positive} ${Math.abs(n).toFixed(1)} mm`;
    output.textContent = `가로 ${direction(value.x, '왼쪽', '오른쪽')} · 세로 ${direction(value.y, '위', '아래')}`;
    for (const button of buttons) {
      button.disabled = !valid(value[button.dataset.axis] + Number(button.dataset.step));
    }
    reset.disabled = value.x === 0 && value.y === 0;
  }

  function set(next) {
    value = next;
    try {
      storage.setItem(KEY, JSON.stringify(value));
      warning.hidden = true;
    } catch {
      warning.hidden = false;
    }
    render();
    onChange();
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const axis = button.dataset.axis;
      set({...value, [axis]: value[axis] + Number(button.dataset.step)});
    });
  }
  reset.addEventListener('click', () => set({...ZERO}));
  render();
  return () => ({...value});
}
