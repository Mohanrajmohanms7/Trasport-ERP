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

@Component({
  selector: 'app-quick-trip',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, FormValidationDirective, QuickCreateComponent],
  templateUrl: './quick-trip.html'
})
export class QuickTripComponent implements OnInit {
  private http = inject(HttpClient);
  private notify = inject(FfNotificationService);
  private confirm = inject(AppConfirmService);
  readonly perms = inject(PermissionStore);
  readonly qcService = inject(QuickCreateService);
  readonly qc = new QuickCreateHost();

  customers = signal<any[]>([]);
  materials = signal<any[]>([]);
  vehicles = signal<any[]>([]);
  drivers = signal<any[]>([]);
  quarries = signal<any[]>([]);
  loading = signal(true);
  saving = signal(false);
  regularDriverId = signal<number | null>(null);
  result = signal<any>(null);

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
      this.notify.warning('Select Customer, Material, Lorry, and enter a Quantity above 0.');
      return;
    }
    if ((mode === 'COMPLETE' || mode === 'BILL') && !this.driverId) {
      this.notify.warning('Select a Driver to complete or bill this trip.');
      return;
    }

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
    this.http.post<any>('/api/v1/quick-trips', payload).subscribe({
      next: res => {
        this.saving.set(false);
        const data = res?.data;
        this.result.set(data);
        this.notify.success(mode === 'BILL' ? 'Quick Trip saved and billed!' : 'Quick Trip saved!');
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
              title: 'Use Different Driver?',
              message: detail,
              type: 'warning',
              confirmText: 'Yes, Continue'
            },
            () => this.submit(mode, true)
          );
          return;
        }
        this.notify.error(detail);
      }
    });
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
    this.result.set(null);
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
