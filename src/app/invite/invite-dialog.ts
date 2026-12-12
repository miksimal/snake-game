import { Component, ElementRef, input, signal, viewChild } from '@angular/core';

@Component({
  selector: 'app-invite-dialog',
  templateUrl: './invite-dialog.html',
  styleUrl: './invite-dialog.css',
})
export class InviteDialog {
  readonly url = input.required<string>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly qrCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('qr');
  readonly sendLabel = signal('Copy link');
  readonly shortUrl = () => this.url().replace(/^https:\/\//, '');

  async open() {
    this.sendLabel.set(typeof navigator.share === 'function' ? 'Share link' : 'Copy link');
    this.dialog().nativeElement.showModal();
    try {
      // qrcode is lazy-loaded so the game never waits for it.
      const { default: QRCode } = await import('qrcode');
      const canvas = this.qrCanvas().nativeElement;
      await QRCode.toCanvas(canvas, this.url(), { width: 640, margin: 2 });
      canvas.removeAttribute('style');
    } catch (error) {
      console.error(error);
    }
  }

  close() {
    this.dialog().nativeElement.close();
  }

  async send() {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({
          title: 'Snake Arena',
          text: 'Come and make me crash 🐍',
          url: this.url(),
        });
      } else {
        await navigator.clipboard.writeText(this.url());
        this.sendLabel.set('Copied!');
      }
    } catch {
      // Closing the share sheet is not an error.
    }
  }
}
