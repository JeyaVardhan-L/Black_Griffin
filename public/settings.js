// The settings panel. Changes are sent as they are made; there is no save button.

const SEND_AFTER_MS = 250;
const FIELDS = ['target', 'speed', 'dwellMinSec', 'dwellMaxSec'];

export function createSettings() {
  const form = document.getElementById('form');
  const message = document.getElementById('form-message');
  const regionList = document.getElementById('regions');
  let defaults;
  let sendTimer;
  let sending = 0;

  const regionInputs = () => [...regionList.querySelectorAll('input')];

  function say(text, field) {
    message.textContent = text;
    message.classList.toggle('is-error', Boolean(field));
    for (const name of ['dwellMinSec', 'dwellMaxSec']) {
      form.elements[name].setAttribute('aria-invalid', String(field === name));
    }
  }

  /** Repaint the figures beside the sliders. */
  function drawOutputs() {
    document.getElementById('target-out').value = form.elements.target.value;
    document.getElementById('speed-out').value = `${Number(form.elements.speed.value)}x`;
    const inputs = regionInputs();
    const sum = inputs.reduce((total, input) => total + input.valueAsNumber, 0);
    for (const input of inputs) {
      const share = sum ? Math.round((input.valueAsNumber / sum) * 100) : 0;
      input.closest('.field').querySelector('output').value = `${share}%`;
      input.setAttribute('aria-valuetext', `${share}% of visitors`);
    }
  }

  const read = () => ({
    ...Object.fromEntries(FIELDS.map((name) => [name, form.elements[name].valueAsNumber])),
    geoWeights: Object.fromEntries(regionInputs().map((input) => [input.dataset.region, input.valueAsNumber])),
  });

  function fill(config) {
    for (const name of FIELDS) form.elements[name].value = config[name];
    for (const input of regionInputs()) input.value = config.geoWeights[input.dataset.region];
    drawOutputs();
  }

  async function send() {
    sendTimer = undefined;
    sending += 1;
    try {
      const response = await fetch('/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(read()),
      });
      if (response.ok) say('Saved. The count moves over the next minute or so.');
      else {
        const { error, field } = await response.json();
        say(error, field ?? 'form');
      }
    } catch {
      say('Not saved: the simulator did not answer.', 'form');
    } finally {
      sending -= 1;
    }
  }

  function sendSoon() {
    clearTimeout(sendTimer);
    sendTimer = setTimeout(send, SEND_AFTER_MS);
  }

  form.addEventListener('input', () => {
    drawOutputs();
    sendSoon();
  });
  form.addEventListener('submit', (event) => event.preventDefault());
  document.getElementById('defaults').addEventListener('click', () => {
    if (!defaults) return;
    fill(defaults);
    sendSoon();
  });

  return {
    /** First message after connecting: limits, regions and current values. */
    load({ config, limits, regions, defaults: startingPoint }) {
      defaults = startingPoint;
      for (const name of FIELDS) Object.assign(form.elements[name], limits[name]);
      regionList.replaceChildren(...Object.entries(regions).map(([region, label]) => {
        const field = document.createElement('div');
        field.className = 'field';
        const id = `region-${region}`;
        const name = Object.assign(document.createElement('label'), { htmlFor: id, textContent: label });
        const input = Object.assign(document.createElement('input'), { type: 'range', id, name: id, ...limits.geoWeight });
        input.dataset.region = region;
        const output = document.createElement('output');
        output.htmlFor = id;
        field.append(name, output, input);
        return field;
      }));
      fill(config);
    },

    /** Settings changed, here or in another window. Never fight the user. */
    update(config) {
      if (sendTimer || sending || form.contains(document.activeElement)) return;
      fill(config);
    },
  };
}
