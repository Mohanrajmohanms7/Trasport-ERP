import { CommonModule } from '@angular/common';
import { Component, HostListener, Injectable, inject, signal } from '@angular/core';

export interface LogoPreviewState {
  src: string;
  title: string;
}

/** Opens a single shared lightbox popup to inspect any company logo anywhere in the app. */
@Injectable({ providedIn: 'root' })
export class LogoPreviewService {
  readonly state = signal<LogoPreviewState | null>(null);

  open(src: string | null | undefined, title?: string): void {
    const clean = (src || '').trim();
    if (!clean) return;
    this.state.set({ src: clean, title: (title || 'Company Logo').trim() });
  }

  close(): void {
    this.state.set(null);
  }
}

@Component({
  selector: 'app-logo-preview-host',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (preview.state(); as p) {
      <div class="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
           role="dialog" aria-modal="true" [attr.aria-label]="p.title + ' preview'"
           (click)="preview.close()">
        <div class="w-full max-w-md rounded-2xl bg-[var(--ff-surface-card)] border border-[var(--ff-border-default)] shadow-2xl overflow-hidden"
             (click)="$event.stopPropagation()">
          <div class="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--ff-border-default)]">
            <h3 class="text-sm font-bold text-[var(--ff-text-primary)] truncate">{{ p.title }}</h3>
            <button type="button" (click)="preview.close()" aria-label="Close preview"
                    class="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--ff-text-muted)] hover:text-[var(--ff-text-primary)] hover:bg-[var(--ff-surface-hover)] transition shrink-0">
              <span class="material-icons text-lg">close</span>
            </button>
          </div>

          <div class="p-6 flex items-center justify-center bg-white min-h-[220px] max-h-[65vh] overflow-auto">
            <img [src]="p.src" [alt]="p.title" class="max-w-full max-h-[55vh] object-contain rounded-lg" />
          </div>

          <div class="flex items-center justify-end gap-2 px-4 py-3 border-t border-[var(--ff-border-default)] bg-[var(--ff-surface-hover)]">
            <button type="button" (click)="download(p)"
                    class="px-3.5 py-2 rounded-lg border border-[var(--ff-border-default)] bg-[var(--ff-surface-card)] text-xs font-semibold text-[var(--ff-text-primary)] hover:bg-[var(--ff-surface-hover)] inline-flex items-center gap-1.5 transition">
              <span class="material-icons text-sm">download</span> Download
            </button>
            <button type="button" (click)="preview.close()"
                    class="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition">
              Close
            </button>
          </div>
        </div>
      </div>
    }
  `
})
export class LogoPreviewHostComponent {
  readonly preview = inject(LogoPreviewService);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.preview.state()) this.preview.close();
  }

  download(p: LogoPreviewState): void {
    const ext = p.src.startsWith('data:image/jpeg') ? 'jpg' : p.src.startsWith('data:image/webp') ? 'webp' : 'png';
    const safeName = p.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'company_logo';
    const a = document.createElement('a');
    a.href = p.src;
    a.download = `${safeName}.${ext}`;
    a.click();
  }
}
