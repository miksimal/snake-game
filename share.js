// Invite overlay: a QR code for the current room link, plus share or copy.
import { roomLink } from './net.js';

const $ = (s) => document.querySelector(s);
const dialog = $('#share');

function currentLink() {
  return roomLink();
}

$('#invite').addEventListener('click', async () => {
  const url = currentLink();
  $('#link').textContent = url.replace(/^https:\/\//, '');
  $('#send').textContent = navigator.share ? 'Share link' : 'Copy link';
  dialog.showModal();
  try {
    const { default: QRCode } = await import('https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm');
    await QRCode.toCanvas($('#qr'), url, { width: 640, margin: 2 });
    $('#qr').removeAttribute('style');
  } catch (error) {
    console.error(error);
  }
});

$('#send').addEventListener('click', async () => {
  const url = currentLink();
  try {
    if (navigator.share) await navigator.share({ title: 'Snake Arena', text: 'Come and make me crash 🐍', url });
    else {
      await navigator.clipboard.writeText(url);
      $('#send').textContent = 'Copied!';
    }
  } catch {}
});

function closeShare() {
  dialog.close();
  $('#invite').blur();
}

$('#close').addEventListener('click', closeShare);
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) closeShare();
});
dialog.addEventListener('close', () => $('#invite').blur());
