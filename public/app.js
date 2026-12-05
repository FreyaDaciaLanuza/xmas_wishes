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