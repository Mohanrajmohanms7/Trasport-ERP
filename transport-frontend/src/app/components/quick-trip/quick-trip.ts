import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { FfNotificationService } from '../../shared-ui/infrastructure/services/ff-notification.service';
import { AppConfirmService } from '../../shared/confirmation-dialog/app-confirm.service';
import { PermissionStore } from '../../shared/permissions/permission-store.service';
import { FormValidationDirective } from '../../shared/form-validation.directive';
import { QuickCreateComponent, QuickCreateHost, QuickCreateService, QuickKind } from '../../shared/quick-create/quick-create';
import { openWhatsApp, formatInr } from '../../shared/whatsapp';
import { InvoiceCustomExportComponent } from '../invoice-details-console/invoice-custom-export';

type QtLang = 'en' | 'ta';

const QT_TEXT: Record<QtLang, Record<string, string>> = {
  en: {
    title: 'Quick Trip',
    subtitle: 'Fill once — automatically creates Booking, Trip, optional Fuel, Bata, Invoice & Receipt.',
    loading: 'Loading customers, lorries, drivers and materials…',
    doneTitle: 'Quick Trip Completed',
    doneSub: 'All records below were created inside one transaction.',
    downloadPdf: 'Download Invoice PDF',
    customPdf: 'Custom PDF',
    shareWhatsApp: 'Share on WhatsApp',
    newTrip: 'New Quick Trip',
    viewTrips: 'View Trips',
    sec1: '1. Trip Details',
    sec2: '2. Optional — Fill Only If Needed',
    customer: 'Customer *',
    chooseCustomer: 'Choose customer…',
    material: 'Material *',
    chooseMaterial: 'Choose material…',
    quantity: 'Quantity *',
    tripDate: 'Trip Date *',
    lorry: 'Lorry *',
    chooseLorry: 'Choose lorry…',
    driver: 'Driver',
    chooseDriver: 'Choose driver…',
    regularDriver: 'Regular driver',
    noDrivers: 'No active drivers found — tap + or add one in',
    driverMaster: 'Driver Master',
    materialRate: 'Material Rate (₹ / Unit)',
    transport: 'Transport (₹)',
    basis: 'Basis',
    perLoad: 'Per Load',
    perUnit: 'Per Unit',
    gst: 'GST %',
    quarry: 'Quarry (Optional)',
    none: 'None',
    dieselLitres: 'Diesel (Litres)',
    dieselAmount: 'Diesel Amount (₹)',
    driverBata: 'Driver Bata (₹)',
    paymentReceived: 'Payment Received (₹)',
    bataByCustomer: 'Bata paid directly by customer (shown under invoice total; excluded from tax & owner expense)',
    paymentMode: 'Payment Mode',
    referenceNo: 'Reference No. (Optional)',
    refPlaceholder: 'UTR / cheque no.',
    slipsHeading: 'Attach Slip Photos (Optional)',
    weighbridgeSlip: 'Weighbridge Slip',
    dieselBill: 'Diesel Bill',
    chooseFile: 'Tap to upload photo or PDF',
    removeFile: 'Remove',
    uploadingSlips: 'Uploading slip photos…',
    savedSlips: 'Slip Attachments',
    estimatedTotal: 'Estimated Invoice Total',
    saveTrip: 'Save Trip',
    saveComplete: 'Save & Complete',
    saveBillPdf: 'Save, Bill & Download PDF',
    saving: 'Saving…',
    upi: 'UPI',
    cash: 'Cash',
    bankTransfer: 'Bank Transfer',
    cheque: 'Cheque'
  },
  ta: {
    title: 'விரைவு டிரிப்',
    subtitle: 'ஒருமுறை நிரப்பவும் — புக்கிங், டிரிப், டீசல், பேட்டா, பில் & ரசீது அனைத்தும் தானாக பதிவாகும்.',
    loading: 'வாடிக்கையாளர்கள், லாரிகள், ஓட்டுநர்கள் & பொருட்கள் ஏற்றப்படுகிறது…',
    doneTitle: 'விரைவு டிரிப் முடிந்தது',
    doneSub: 'கீழே உள்ள அனைத்து பதிவுகளும் ஒரே நேரத்தில் உருவாக்கப்பட்டன.',
    downloadPdf: 'பில் PDF பதிவிறக்கம்',
    customPdf: 'கஸ்டம் PDF',
    shareWhatsApp: 'WhatsApp-ல் அனுப்பு',
    newTrip: 'புதிய விரைவு டிரிப்',
    viewTrips: 'டிரிப்களை பார்',
    sec1: '1. டிரிப் விவரங்கள்',
    sec2: '2. விருப்பம் — தேவையென்றால் மட்டும் நிரப்பவும்',
    customer: 'வாடிக்கையாளர் *',
    chooseCustomer: 'வாடிக்கையாளரை தேர்வு செய்க…',
    material: 'பொருள் *',
    chooseMaterial: 'பொருளை தேர்வு செய்க…',
    quantity: 'அளவு *',
    tripDate: 'டிரிப் தேதி *',
    lorry: 'லாரி *',
    chooseLorry: 'லாரியை தேர்வு செய்க…',
    driver: 'ஓட்டுநர்',
    chooseDriver: 'ஓட்டுநரை தேர்வு செய்க…',
    regularDriver: 'வழக்கமான ஓட்டுநர்',
    noDrivers: 'ஓட்டுநர் இல்லை — + அழுத்தவும் அல்லது சேர்க்க:',
    driverMaster: 'ஓட்டுநர் பட்டியல்',
    materialRate: 'பொருள் விலை (₹ / அலகு)',
    transport: 'வாடகை (₹)',
    basis: 'முறை',
    perLoad: 'ஒரு லோடுக்கு',
    perUnit: 'ஒரு அலகுக்கு',
    gst: 'GST %',
    quarry: 'குவாரி (விருப்பம்)',
    none: 'ஏதுமில்லை',
    dieselLitres: 'டீசல் (லிட்டர்)',
    dieselAmount: 'டீசல் தொகை (₹)',
    driverBata: 'ஓட்டுநர் பேட்டா (₹)',
    paymentReceived: 'பெற்ற தொகை (₹)',
    bataByCustomer: 'பேட்டா வாடிக்கையாளர் நேரடியாக கொடுத்தது (பில் கீழே காட்டப்படும்; வரி மற்றும் செலவில் சேராது)',
    paymentMode: 'பணம் செலுத்திய முறை',
    referenceNo: 'குறிப்பு எண் (விருப்பம்)',
    refPlaceholder: 'UTR / காசோலை எண்',
    slipsHeading: 'சிலிப் புகைப்படங்கள் இணைக்கவும் (விருப்பம்)',
    weighbridgeSlip: 'வேபிரிட்ஜ் சிலிப்',
    dieselBill: 'டீசல் பில்',
    chooseFile: 'புகைப்படம் அல்லது PDF பதிவேற்றவும்',
    removeFile: 'நீக்கு',
    uploadingSlips: 'சிலிப் புகைப்படங்கள் பதிவேற்றப்படுகிறது…',
    savedSlips: 'இணைக்கப்பட்ட சிலிப்கள்',
    estimatedTotal: 'உத்தேச பில் தொகை',
    saveTrip: 'டிரிப் சேமி',
    saveComplete: 'சேமி & முடி',
    saveBillPdf: 'சேமி, பில் & PDF',
    saving: 'சேமிக்கிறது…',
    upi: 'UPI',
    cash: 'ரொக்கம்',
    bankTransfer: 'வங்கி பரிமாற்றம்',
    cheque: 'காசோலை'
  }
};

interface LastTripSnapshot {
  customerName: string;
  customerPhone: string | null;
  materialName: string;
  quantity: number;
  vehicleLabel: string;
  tripDate: string;
}

@Component({
  selector: 'app-quick-trip',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, FormValidationDirective, QuickCreateComponent, InvoiceCustomExportComponent],
  templateUrl: './quick-trip.html'
})
export class QuickTripComponent implements OnInit {
  private http = inject(HttpClient);
  private notify = inject(FfNotificationService);
  private confirm = inject(AppConfirmService);
  readonly perms = inject(PermissionStore);
  readonly qcService = inject(QuickCreateService);
  readonly qc = new QuickCreateHost();

  // Language switch (EN / தமிழ்), saved in localStorage
  lang = signal<QtLang>(this.readSavedLang());

  customers = signal<any[]>([]);
  materials = signal<any[]>([]);
  vehicles = signal<any[]>([]);
  drivers = signal<any[]>([]);
  quarries = signal<any[]>([]);
  loading = signal(true);
  saving = signal(false);
  regularDriverId = signal<number | null>(null);
  result = signal<any>(null);
  customPdfInvoiceId = signal<number | null>(null);
  private lastSnapshot = signal<LastTripSnapshot | null>(null);

  // Optional slip photo uploads
  weighbridgeFile = signal<File | null>(null);
  dieselBillFile = signal<File | null>(null);
  uploadingSlips = signal(false);
  slipStatuses = signal<{ label: string; ok: boolean; detail: string }[]>([]);

  // Core form fields
  customerId: number | null = null;
  materialId: number | null = null;
  quarryId: number | null = null;
  quantity: number | null = 1;
  vehicleId: number | null = null;
  driverId: number | null = null;
  tripDate = this.todayIso();
  rate: number | null = null;
  transportBasis: 'PER_TRIP' | 'PER_UNIT' = 'PER_TRIP';
  transportAmount: number | null = null;
  gstPercentage: number | null = 5;
  remarks = '';

  // Optional fields
  dieselLitres: number | null = null;
  dieselAmount: number | null = null;
  fuelPaymentMethod = 'CASH';
  bataAmount: number | null = null;
  bataPaidByCustomer = true;
  paymentAmount: number | null = null;
  paymentMethod = 'UPI';
  paymentReference = '';

  readonly showFuel = computed(() => this.perms.can('fuel', 'add'));
  readonly showBata = computed(() => this.perms.can('trips', 'add'));
  readonly showBilling = computed(() => this.perms.can('invoices', 'add'));
  readonly showPayment = computed(() => this.perms.can('receipts', 'add'));

  readonly isRegularDriver = computed(() =>
    this.driverId != null && this.regularDriverId() != null && this.driverId === this.regularDriverId()
  );

  t(key: string): string {
    return QT_TEXT[this.lang()][key] ?? QT_TEXT.en[key] ?? key;
  }

  setLang(l: QtLang): void {
    this.lang.set(l);
    try { localStorage.setItem('qt-lang', l); } catch {}
  }

  private readSavedLang(): QtLang {
    try {
      const saved = localStorage.getItem('qt-lang');
      return saved === 'ta' ? 'ta' : 'en';
    } catch {
      return 'en';
    }
  }

  ngOnInit(): void {
    const extract = (r: any) => (r?.data?.content || r?.data || []) as any[];
    let pending = 5;
    const done = () => { if (--pending <= 0) this.loading.set(false); };
    const usable = (list: any[]) =>
      list.filter(x => !x?.isDeleted && (x?.status || 'ACTIVE').toUpperCase() !== 'INACTIVE');
    const fail = (label: string) => (e: any) => {
      this.notify.error(e?.error?.errors?.[0] || e?.error?.message || `Could not load ${label}.`);
      done();
    };

    // Match Dispatch Loads: fetch without strict status param so records with null code/name or custom active statuses aren't dropped.
    this.http.get<any>('/api/v1/customers', { params: { size: 500, sort: 'name,asc' } }).subscribe({
      next: r => { this.customers.set(usable(extract(r))); done(); },
      error: fail('customers')
    });
    this.http.get<any>('/api/v1/materials', { params: { size: 500, sort: 'name,asc' } }).subscribe({
      next: r => { this.materials.set(usable(extract(r))); done(); },
      error: fail('materials')
    });
    this.http.get<any>('/api/v1/vehicles', { params: { size: 500, sort: 'code,asc' } }).subscribe({
      next: r => { this.vehicles.set(usable(extract(r))); done(); },
      error: fail('lorries')
    });
    this.http.get<any>('/api/v1/drivers', { params: { size: 500, sort: 'name,asc' } }).subscribe({
      next: r => { this.drivers.set(usable(extract(r))); done(); },
      error: fail('drivers')
    });
    this.http.get<any>('/api/v1/quarries', { params: { size: 500, sort: 'name,asc' } }).subscribe({
      next: r => { this.quarries.set(usable(extract(r))); done(); },
      error: fail('quarries')
    });
  }

  addQuick(kind: QuickKind): void {
    this.qc.start(kind, '', (rec: any) => {
      if (kind === 'customer') {
        this.customers.set([...this.customers(), rec].sort((a, b) => (a.name || '').localeCompare(b.name || '')));
        this.customerId = rec.id;
      } else if (kind === 'material') {
        this.materials.set([...this.materials(), rec].sort((a, b) => (a.name || '').localeCompare(b.name || '')));
        this.onMaterialChange(rec.id);
      } else if (kind === 'vehicle') {
        this.vehicles.set([...this.vehicles(), rec].sort((a, b) => (a.code || a.name || '').localeCompare(b.code || b.name || '')));
        this.onVehicleChange(rec.id);
      } else if (kind === 'driver') {
        this.drivers.set([...this.drivers(), rec].sort((a, b) => (a.name || '').localeCompare(b.name || '')));
        this.driverId = rec.id;
      } else if (kind === 'quarry') {
        this.quarries.set([...this.quarries(), rec].sort((a, b) => (a.name || '').localeCompare(b.name || '')));
        this.quarryId = rec.id;
      }
    });
  }

  onMaterialChange(id: number | null): void {
    this.materialId = id;
    const mat = this.materials().find(m => m.id === id);
    if (mat && (this.rate == null || this.rate === 0) && mat.defaultRate > 0) {
      this.rate = Number(mat.defaultRate);
    }
  }

  onVehicleChange(id: number | null): void {
    this.vehicleId = id;
    this.regularDriverId.set(null);
    if (!id) return;
    this.http.get<any>(`/api/v1/vehicles/${id}/driver`).subscribe({
      next: r => {
        const list = (Array.isArray(r?.data) ? r.data : (r?.data?.content || [])) as any[];
        const active = list.find((x: any) => !x.removalDate && !x.isDeleted && x.driver?.id);
        if (active?.driver?.id) {
          this.regularDriverId.set(active.driver.id);
          this.driverId = active.driver.id;
          // Ensure the assigned driver appears in the dropdown even if outside the initial page/filter.
          if (!this.drivers().some(d => d.id === active.driver.id)) {
            this.drivers.set([active.driver, ...this.drivers()]);
          }
        }
      },
      error: () => {}
    });
  }

  onPickSlip(kind: 'weighbridge' | 'diesel', ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const maxBytes = isPdf ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      this.notify.warning(isPdf ? 'PDF file must be under 10 MB.' : 'Image file must be under 5 MB.');
      return;
    }
    if (kind === 'weighbridge') this.weighbridgeFile.set(file);
    else this.dieselBillFile.set(file);
  }

  clearSlip(kind: 'weighbridge' | 'diesel'): void {
    if (kind === 'weighbridge') this.weighbridgeFile.set(null);
    else this.dieselBillFile.set(null);
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  estimatedTotal(): number {
    const qty = Number(this.quantity) || 0;
    const r = Number(this.rate) || 0;
    const tr = Number(this.transportAmount) || 0;
    const gst = Number(this.gstPercentage) || 0;
    const transportTotal = this.transportBasis === 'PER_UNIT' ? tr * qty : tr;
    const taxable = qty * r + transportTotal;
    return Math.round(taxable * (1 + gst / 100) * 100) / 100;
  }

  submit(mode: 'SAVE' | 'COMPLETE' | 'BILL', confirmDriverOverride = false): void {
    if (this.saving()) return;
    if (!this.customerId || !this.materialId || !this.vehicleId || !this.quantity || this.quantity <= 0) {
      this.notify.warning(this.lang() === 'ta'
        ? 'வாடிக்கையாளர், பொருள், லாரி மற்றும் 0-க்கு மேல் அளவை உள்ளிடவும்.'
        : 'Select Customer, Material, Lorry, and enter a Quantity above 0.');
      return;
    }
    if ((mode === 'COMPLETE' || mode === 'BILL') && !this.driverId) {
      this.notify.warning(this.lang() === 'ta'
        ? 'டிரிப்பை முடிக்க அல்லது பில் போட ஓட்டுநரை தேர்வு செய்யவும்.'
        : 'Select a Driver to complete or bill this trip.');
      return;
    }

    const cust = this.customers().find(c => c.id === this.customerId);
    const mat = this.materials().find(m => m.id === this.materialId);
    const veh = this.vehicles().find(v => v.id === this.vehicleId);
    const snap: LastTripSnapshot = {
      customerName: cust?.name || '',
      customerPhone: cust?.phone || null,
      materialName: mat?.name || '',
      quantity: Number(this.quantity),
      vehicleLabel: veh?.code || veh?.name || '',
      tripDate: this.tripDate
    };

    const payload = {
      customerId: this.customerId,
      materialId: this.materialId,
      quarryId: this.quarryId,
      quantity: this.quantity,
      vehicleId: this.vehicleId,
      driverId: this.driverId,
      confirmDriverOverride,
      tripDate: this.tripDate,
      rate: this.rate ?? 0,
      transportBasis: this.transportBasis,
      transportAmount: this.transportAmount ?? 0,
      gstPercentage: this.gstPercentage ?? 5,
      dieselLitres: this.dieselLitres || null,
      dieselAmount: this.dieselAmount || null,
      fuelPaymentMethod: this.fuelPaymentMethod,
      bataAmount: this.bataAmount || null,
      bataPaidByCustomer: this.bataPaidByCustomer,
      paymentAmount: this.paymentAmount || null,
      paymentMethod: this.paymentMethod,
      paymentReference: this.paymentReference || null,
      mode,
      remarks: this.remarks || null
    };

    this.saving.set(true);
    this.slipStatuses.set([]);
    this.http.post<any>('/api/v1/quick-trips', payload).subscribe({
      next: res => {
        this.saving.set(false);
        const data = res?.data;
        this.lastSnapshot.set(snap);
        this.result.set(data);
        this.notify.success(mode === 'BILL'
          ? (this.lang() === 'ta' ? 'விரைவு டிரிப் சேமித்து பில் போடப்பட்டது!' : 'Quick Trip saved and billed!')
          : (this.lang() === 'ta' ? 'விரைவு டிரிப் சேமிக்கப்பட்டது!' : 'Quick Trip saved!'));
        this.uploadSelectedSlips(data);
        if (mode === 'BILL' && data?.invoiceId) {
          this.downloadInvoicePdf(data.invoiceId, data.invoiceNumber);
        }
      },
      error: err => {
        this.saving.set(false);
        const title = err?.error?.message || '';
        const detail = err?.error?.errors?.[0] || title || 'Could not save Quick Trip.';
        if (!confirmDriverOverride && /different driver|regular driver/i.test(title + ' ' + detail)) {
          this.confirm.ask(
            {
              title: this.lang() === 'ta' ? 'வேறு ஓட்டுநரைப் பயன்படுத்தவா?' : 'Use Different Driver?',
              message: detail,
              type: 'warning',
              confirmText: this.lang() === 'ta' ? 'ஆம், தொடரவும்' : 'Yes, Continue'
            },
            () => this.submit(mode, true)
          );
          return;
        }
        this.notify.error(detail);
      }
    });
  }

  private uploadSelectedSlips(data: any): void {
    const tasks: { label: string; entityType: string; entityId: number; category: string; file: File }[] = [];
    const wb = this.weighbridgeFile();
    const db = this.dieselBillFile();
    if (wb && data?.bookingId) {
      tasks.push({
        label: this.t('weighbridgeSlip'),
        entityType: 'BOOKING',
        entityId: data.bookingId,
        category: 'WEIGHBRIDGE_SLIP',
        file: wb
      });
    }
    if (db && (data?.fuelEntryId || data?.bookingId)) {
      tasks.push({
        label: this.t('dieselBill'),
        entityType: data?.fuelEntryId ? 'FUEL_ENTRY' : 'BOOKING',
        entityId: data?.fuelEntryId || data.bookingId,
        category: 'FUEL_BILL',
        file: db
      });
    }
    if (!tasks.length) return;

    this.uploadingSlips.set(true);
    let pending = tasks.length;
    const statuses: { label: string; ok: boolean; detail: string }[] = [];
    const done = () => {
      if (--pending <= 0) {
        this.uploadingSlips.set(false);
        this.slipStatuses.set(statuses);
      }
    };

    for (const task of tasks) {
      const form = new FormData();
      form.append('entityType', task.entityType);
      form.append('entityId', String(task.entityId));
      form.append('file', task.file);
      form.append('category', task.category);
      form.append('remarks', `Quick Trip ${data?.tripNumber || ''}`.trim());
      this.http.post<any>('/api/v1/attachments', form).subscribe({
        next: () => {
          const where = task.entityType === 'FUEL_ENTRY' ? 'Fuel Log' : 'Booking';
          statuses.push({ label: task.label, ok: true, detail: `Saved to ${where}` });
          done();
        },
        error: e => {
          const msg = e?.error?.errors?.[0] || e?.error?.message || 'Upload failed';
          statuses.push({ label: task.label, ok: false, detail: msg });
          this.notify.warning(`${task.label}: ${msg}. Trip is saved — you can attach it later.`);
          done();
        }
      });
    }
  }

  shareTripWhatsApp(r: any): void {
    const snap = this.lastSnapshot();
    const lines = [
      `Trip Update: ${r?.tripNumber || '-'} (${r?.tripStatus || 'SAVED'})`,
      snap?.tripDate ? `Date: ${snap.tripDate}` : '',
      snap?.customerName ? `Customer: ${snap.customerName}` : '',
      snap?.vehicleLabel ? `Lorry: ${snap.vehicleLabel}` : '',
      snap?.materialName ? `Material: ${snap.materialName} × ${snap.quantity}` : '',
      r?.invoiceNumber ? `Invoice: ${r.invoiceNumber} — ${formatInr(r.invoiceNetAmount)}` : '',
      r?.receiptNumber ? `Payment Received: ${r.receiptNumber}` : '',
      'Thank you!'
    ].filter(Boolean);
    const hadPhone = openWhatsApp(snap?.customerPhone, lines.join('\n'));
    if (!hadPhone) {
      this.notify.info(this.lang() === 'ta'
        ? 'வாடிக்கையாளர் போன் எண் இல்லை — WhatsApp-ல் தொடர்பை தேர்வு செய்யவும்.'
        : 'No phone number saved for this customer — pick the contact in WhatsApp.');
    }
  }

  downloadInvoicePdf(invoiceId: number, invoiceNumber?: string): void {
    this.http.get(`/api/v1/invoices/${invoiceId}/pdf`, { responseType: 'blob' }).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `invoice_${invoiceNumber || invoiceId}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.notify.warning('Invoice saved, but PDF download failed. Open Invoices to download it.')
    });
  }

  reset(): void {
    this.customPdfInvoiceId.set(null);
    this.result.set(null);
    this.lastSnapshot.set(null);
    this.slipStatuses.set([]);
    this.weighbridgeFile.set(null);
    this.dieselBillFile.set(null);
    this.quantity = 1;
    this.rate = null;
    this.transportAmount = null;
    this.dieselLitres = null;
    this.dieselAmount = null;
    this.bataAmount = null;
    this.paymentAmount = null;
    this.paymentReference = '';
    this.remarks = '';
  }

  private todayIso(): string {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  }
}
