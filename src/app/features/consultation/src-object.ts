import { Directive, ElementRef, effect, inject, input } from '@angular/core';

/** Binds a local MediaStream to a <video> element (muted, so there is never echo). */
@Directive({ selector: 'video[meSrcObject]' })
export class SrcObject {
  readonly stream = input<MediaStream | null>(null, { alias: 'meSrcObject' });
  private readonly el = inject<ElementRef<HTMLVideoElement>>(ElementRef).nativeElement;

  constructor() {
    this.el.muted = true;
    this.el.playsInline = true;
    effect(() => {
      const s = this.stream();
      if (this.el.srcObject !== s) this.el.srcObject = s;
      if (s) void this.el.play().catch(() => undefined);
    });
  }
}
