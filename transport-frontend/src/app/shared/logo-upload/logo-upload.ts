import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { LogoPreviewService } from './logo-preview';

/**
 * Reusable Company Logo picker.
 * Auto-resizes PNG / JPG / WebP images in the browser (max 320x160 px) and emits a compact
 * data URL stored in `companies.logo` (works permanently on Render/Neon & Invoice PDFs).
 */
@Component({
  selector: 'app-logo-upload',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--ff-border-default)] bg-[var(--ff-surface-hover)] p-3">
      <div class="w-20 h-14 rounded-lg border border-[var(--ff-border-default)] bg-white flex items-center justify-center overflow-hidden shrink-0">
        @if (value) {
          <button type="button" (click)="logoPreview.open(value, label)" title="Click to preview" aria-label="Preview logo"
                  class="w-full h-full flex items-center justify-center cursor-zoom-in hover:opacity-90 transition">
            <img [src]="value" alt="Company logo preview" class="max-w-full max-h-full object-contain p-1" />
          </button>
        } @else {
          <span class="material-icons text-slate-300 text-2xl">business</span>
        }
      </div>

      <div class="flex-1 min-w-[160px] space-y-1">
        <div class="text-xs font-bold text-[var(--ff-text-primary)]">{{ label }}</div>
        <div class="text-[11px] text-[var(--ff-text-muted)]">
          PNG, JPG or WebP · auto-resized for app header &amp; invoice PDFs.
        </div>
        @if (error()) {
          <div class="text-[11px] font-medium text-rose-600 dark:text-rose-400">{{ error() }}</div>
        }
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <label class="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition">
          <span class="material-icons text-sm">upload</span>
          <span>{{ value ? 'Change' : 'Upload Logo' }}</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" class="hidden" (change)="onFileSelected($event)" />
        </label>
        @if (value) {
          <button type="button" (click)="clear()"
                  class="px-2.5 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold inline-flex items-center gap-1 transition">
            <span class="material-icons text-sm">delete_outline</span>
            <span>Remove</span>
          </button>
        }
      </div>
    </div>
  `
})
export class LogoUploadComponent {
  readonly logoPreview = inject(LogoPreviewService);
  @Input() label = 'Company Logo';
  @Input() value: string | null | undefined = '';
  @Output() valueChange = new EventEmitter<string>();

  error = signal<string>('');

  private static readonly MAX_WIDTH = 320;
  private static readonly MAX_HEIGHT = 160;
  private static readonly MAX_RAW_BYTES = 5 * 1024 * 1024;
  private static readonly MAX_DATA_URL_LEN = 320_000;

  onFileSelected(event: Event): void {
    this.error.set('');
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      this.error.set('Please select a PNG, JPG, or WebP image.');
      return;
    }
    if (file.size > LogoUploadComponent.MAX_RAW_BYTES) {
      this.error.set('Image must be under 5 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => this.error.set('Could not read the selected image.');
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => this.error.set('Invalid image file.');
      img.onload = () => {
        const scale = Math.min(
          1,
          LogoUploadComponent.MAX_WIDTH / Math.max(1, img.width),
          LogoUploadComponent.MAX_HEIGHT / Math.max(1, img.height)
        );
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          this.error.set('Could not process image.');
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        // Always output PNG or JPEG so backend Invoice/Proforma PDFs (OpenPDF/iText) render the logo reliably.
        let out = file.type === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88);
        if (out.length > LogoUploadComponent.MAX_DATA_URL_LEN) {
          out = canvas.toDataURL('image/jpeg', 0.78);
        }
        if (out.length > LogoUploadComponent.MAX_DATA_URL_LEN) {
          out = canvas.toDataURL('image/jpeg', 0.65);
        }
        if (out.length > LogoUploadComponent.MAX_DATA_URL_LEN) {
          this.error.set('Image is still too large after resizing. Try a simpler logo.');
          return;
        }
        this.value = out;
        this.valueChange.emit(out);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  clear(): void {
    this.error.set('');
    this.value = '';
    this.valueChange.emit('');
  }
}
