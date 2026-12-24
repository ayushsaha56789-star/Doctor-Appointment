import { Directive, ElementRef, booleanAttribute, effect, inject, input } from '@angular/core';

/**
 * Binds a MediaStream to a <video> or <audio> element. It is muted unless `meAudible` is
 * set, so your own preview never echoes: only the other side's sound is played, once.
 */
@Directive({ selector: 'video[meSrcObject], audio[meSrcObject]' })
export class SrcObject {
  readonly stream = input<MediaStream | null>(null, { alias: 'meSrcObject' });
  readonly audible = input(false, { alias: 'meAudible', transform: booleanAttribute });
  private readonly el = inject<ElementRef<HTMLMediaElement>>(ElementRef).nativeElement;

  constructor() {
    if (this.el instanceof HTMLVideoElement) this.el.playsInline = true;
    effect(() => {
      this.el.muted = !this.audible();
      const s = this.stream();
      if (this.el.srcObject !== s) this.el.srcObject = s;
      if (s) void this.el.play().catch(() => undefined);
    });
  }
}
