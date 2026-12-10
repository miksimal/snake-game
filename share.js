// Invite overlay: a QR code for people in the room, a share sheet or copy for everyone else.
const $ = (s) => document.querySelector(s);
const url = location.href;

$('#invite').addEventListener('click', async () => {
  $('#link').textContent = url.replace(/^https:\/\//, '');
  $('#send').textContent = navigator.share ? 'Share link' : 'Copy link';
  $('#share').showModal();
  try {
    // Loaded on demand, so the game never waits for it.
    const { default: QRCode } = await import('https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm');
    await QRCode.toCanvas($('#qr'), url, { width: 640, margin: 2 });
    $('#qr').removeAttribute('style'); // let the stylesheet size it
  } catch (error) {
    console.error(error);
  }
});

$('#send').addEventListener('click', async () => {
  try {
    if (navigator.share) await navigator.share({ title: 'Snake Arena', text: 'Come and make me crash 🐍', url });
    else {
      await navigator.clipboard.writeText(url);
      $('#send').textContent = 'Copied!';
    }
  } catch {} // closing the share sheet is not an error
});

$('#close').addEventListener('click', () => $('#share').close());
