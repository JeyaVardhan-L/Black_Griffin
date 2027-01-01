// How a page talks to the simulator. This version uses the Node server; the
// static build swaps in browser/connection.js, which has the same functions.

/** Shown above the event stream in the landing page preview. */
export const STREAM_LABEL = `ws://${location.host}/live`;

/** Receive messages until the page closes, reconnecting when the line drops. */
export function connect({ onMessage, onOpen = () => {}, onClose = () => {} }) {
  let retryMs = 1000;
  const open = () => {
    const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`);
    socket.addEventListener('open', () => {
      retryMs = 1000;
      onOpen();
    });
    socket.addEventListener('message', ({ data }) => onMessage(JSON.parse(data)));
    socket.addEventListener('close', () => {
      onClose();
      setTimeout(open, retryMs);
      retryMs = Math.min(retryMs * 2, 10000);
    });
  };
  open();
}

/** Returns {} when saved, or { error, field }. */
export async function saveConfig(patch) {
  const response = await fetch('api/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return response.ok ? {} : response.json();
}

export const WORLD_URL = 'api/world';
