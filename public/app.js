const $ = (id) => document.getElementById(id);

// Falling snow
for (let i = 0; i < 50; i++) {
  const flake = document.createElement('span');
  flake.className = 'flake';
  flake.textContent = '❄';
  flake.style.left = `${Math.random() * 100}%`;
  flake.style.fontSize = `${8 + Math.random() * 14}px`;
  flake.style.opacity = 0.3 + Math.random() * 0.6;
  flake.style.animationDuration = `${8 + Math.random() * 10}s`;
  flake.style.animationDelay = `${-Math.random() * 18}s`;
  $('snow').appendChild(flake);
}

// Anonymous ID so you don't get your own messages back
function getSenderId() {
  const fresh = Date.now().toString(36) + Math.random().toString(36).slice(2);
  try {
    const saved = localStorage.getItem('senderId');
    if (saved) return saved;
    localStorage.setItem('senderId', fresh);
  } catch { /* storage blocked: use a temporary ID */ }
  return fresh;
}
const senderId = getSenderId();

$('message').addEventListener('input', () => {
  $('count').textContent = `${$('message').value.length} / 300`;
});

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('error').textContent = '';
  $('send').disabled = true;
  $('send').textContent = 'Sending to the North Pole...';

  try {
    const response = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: $('name').value, message: $('message').value, senderId }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);

    // textContent (never innerHTML) keeps visitors' messages from running as code
    $('resultTitle').textContent = data.received ? 'A gift for you!' : 'Wish received!';
    let text = 'There is no message to unwrap just yet.';
    if (data.sendOnly) text = "Thank you! You're one of our first senders, helping fill Santa's sack for others.";
    if (data.received) text = data.received.message;
    $('giftMessage').textContent = text;
    $('giftName').textContent = data.received ? `— ${data.received.name}` : '';
    $('pending').hidden = !data.pending;
    $('form').hidden = true;
    $('result').hidden = false;
  } catch (err) {
    $('error').textContent = err.message || 'Could not send. Check your connection.';
  } finally {
    $('send').disabled = false;
    $('send').textContent = '🎁 Send my wish';
  }
});

$('again').addEventListener('click', () => {
  $('message').value = '';
  $('count').textContent = '0 / 300';
  $('result').hidden = true;
  $('form').hidden = false;
  $('message').focus();
});

// ---- Admin: press Ctrl + U, type your secret code, press Enter ----
let typed = null; // null means we are not listening for a code
let adminCode = '';
let timer;

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === 'u') {
    event.preventDefault(); // stops the browser's "view source"
    typed = '';
    clearTimeout(timer);
    timer = setTimeout(() => { typed = null; }, 15000);
    return;
  }
  if (typed === null) return;
  if (event.key === 'Escape') { typed = null; return; }
  if (event.key === 'Enter') {
    event.preventDefault();
    adminCode = typed;
    typed = null;
    openAdmin();
    return;
  }
  if (event.key === 'Backspace') typed = typed.slice(0, -1);
  else if (event.key.length === 1) typed += event.key;
  else return;
  event.preventDefault();
});

async function adminFetch(url, method = 'GET') {
  const response = await fetch(url, { method, headers: { 'x-admin-code': adminCode } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text; // never innerHTML: entries come from strangers
  return node;
}

async function openAdmin() {
  let entries;
  try {
    entries = await adminFetch('/api/admin/messages');
  } catch (err) {
    alert(err.message);
    return;
  }
  const list = $('adminList');
  list.replaceChildren();
  const showCount = () => { $('adminCount').textContent = `${list.children.length} entries`; };

  for (const entry of entries) {
    const item = document.createElement('li');
    const when = new Date(entry.createdAt).toLocaleString();
    const details = () => `${entry.name}, ${when}${entry.approved ? '' : ' (not approved)'}${entry.receivedAt ? ' (already given)' : ''}`;
    const info = element('small', details());
    const remove = element('button', 'Delete');
    remove.type = 'button';
    remove.addEventListener('click', async () => {
      if (!confirm('Delete this entry for good?')) return;
      try {
        await adminFetch(`/api/admin/messages/${entry._id}`, 'DELETE');
        item.remove();
        showCount();
      } catch (err) {
        alert(err.message);
      }
    });
    item.append(element('p', entry.message), info);

    if (!entry.approved) {
      const approve = element('button', 'Approve');
      approve.type = 'button';
      approve.className = 'approve';
      approve.addEventListener('click', async () => {
        approve.disabled = true;
        try {
          await adminFetch(`/api/admin/messages/${entry._id}/approve`, 'PATCH');
          entry.approved = true;
          info.textContent = details();
          approve.remove();
        } catch (err) {
          approve.disabled = false;
          alert(err.message);
        }
      });
      item.append(approve);
    }
    item.append(remove);
    list.append(item);
  }
  showCount();
  $('admin').showModal();
}

$('adminClose').addEventListener('click', () => $('admin').close());
$('admin').addEventListener('close', () => { adminCode = ''; $('adminList').replaceChildren(); });