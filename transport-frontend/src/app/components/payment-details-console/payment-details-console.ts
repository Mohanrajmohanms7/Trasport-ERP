import { FfCanDirective } from '../../shared/permissions/ff-can.directive';
import { HttpClient } from '@angular/common/http';
import { AppConfirmService } from '../../shared/confirmation-dialog/app-confirm.service';
import { FormValidationDirective } from '../../shared/form-validation.directive';
import { FeatureService } from '../../services/feature.service';
import { AttachmentsPanelComponent } from '../../shared/attachments-panel/attachments-panel';
import { ExportButtonsComponent } from '../../shared/export-buttons/export-buttons';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormControl, FormGroup, Validators, ReactiveFormsModule, FormArray } from '@angular/forms';

import { PaymentMgmtService, CustomerReceipt, CustomerLedger } from '../../services/payment-mgmt.service';
import { MasterService } from '../../services/master.service';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialog } from '@angular/material/dialog';
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog/confirmation-dialog';
import { FfDropdownComponent, FfSelectOption, FfTextboxComponent, FfNumberComponent, FfButtonComponent } from '@ff/ui';
import { resolveTenantCompanyId } from '../../shared/tenant-context';
import { FfNotificationService } from '../../shared-ui/infrastructure/services/ff-notification.service';

import { PickerService, activeOrSelected, tripLabel } from '../../services/picker.service';
import { QuickCreateComponent, QuickCreateHost, QuickCreateService } from '../../shared/quick-create/quick-create';
import { openWhatsApp, formatInr } from '../../shared/whatsapp';
import { LookupAddComponent, LookupAddHost, LookupAddService } from '../../shared/lookup-add/lookup-add';
@Component({
  selector: 'app-payment-details-console',
  standalone: true,
imports: [FfCanDirective, LookupAddComponent, FormValidationDirective, AttachmentsPanelComponent, ExportButtonsComponent, QuickCreateComponent, 
    CommonModule,
    ReactiveFormsModule,
    MatTabsModule,
    MatCardModule,
    MatButtonModule,
    MatDialogModule,
    FfDropdownComponent,
    FfTextboxComponent,
    FfNumberComponent,
    FfButtonComponent
  ],
  templateUrl: './payment-details-console.html',
  styles: []
})
export class PaymentDetailsConsoleComponent implements OnInit {
  /** Ready for billing: the customer's completed, not-yet-invoiced trips (invoice them, then allocate this receipt). */
  private rbHttp = inject(HttpClient);
  readyBilling = signal<{ trips: number; tripIds: number[]; amount: number } | null>(null);
  rbBusy = signal(false);
  rbDraft = signal<{ id: number; number: string } | null>(null);
  private rbCustomer: number | null = null;
  private appConfirm = inject(AppConfirmService);
  /** Subscription feature access (hides tabs/buttons not in the client's plan). */
  readonly features = inject(FeatureService);
  private paymentMgmtService = inject(PaymentMgmtService);
  private masterService = inject(MasterService);
  private picker = inject(PickerService);
  private fb = inject(FormBuilder);
  private dialog = inject(MatDialog);
  private notify = inject(FfNotificationService);

  private companyId = resolveTenantCompanyId();

  // States
  activeTab = signal<string>('receipts'); // 'receipts' | 'ledger'
  loading = signal<boolean>(false);
  showEditor = signal<boolean>(false);
  editingReceipt = signal<CustomerReceipt | null>(null);

  // Phase 35 Filter States & Pagination Signals
  page = signal<number>(0);
  pageSize = signal<number>(20);
  totalElements = signal<number>(0);

  searchControl = new FormControl<string>('');
  customerFilterControl = new FormControl<number | ''>('');
  statusControl = new FormControl<string>('');
  paymentMethodControl = new FormControl<string>('');
  fromDateControl = new FormControl<string>('');
  toDateControl = new FormControl<string>('');

  // Phase 35 Detail Overlay Signal & Timeline States
  selectedReceiptDetail = signal<any | null>(null);
  showDetailView = signal<boolean>(false);
  auditTrail = signal<any[]>([]);
  paymentHistorySummary = signal<any | null>(null);

  // Phase 36 Print Signals & Views
  showPrintPreview = signal<boolean>(false);
  printData = signal<any | null>(null);
  showPrintHistory = signal<boolean>(false);
  printHistory = signal<any | null>(null);

  // Phase 37 Dashboard Signals & Views
  showDashboard = signal<boolean>(false);
  dashboardLoading = signal<boolean>(false);
  dashboardError = signal<string | null>(null);
  
  settlementSummary = signal<any | null>(null);
  customerOutstanding = signal<any[]>([]);
  agingSummary = signal<any | null>(null);
  agingInvoices = signal<any[]>([]);
  reconciliationRows = signal<any[]>([]);
  paymentPerformance = signal<any[]>([]);
  recentApprovedReceipts = signal<any[]>([]);
  
  
  
  dashboardFromDateControl = new FormControl<string>('');
  dashboardToDateControl = new FormControl<string>('');





  // Lists
  receipts = signal<any[]>([]);
  ledgerEntries = signal<CustomerLedger[]>([]);
  customers = signal<any[]>([]);
  readonly customerPick = this.picker.bind('customers', this.customers);
  readonly qc = inject(QuickCreateService);
  readonly quick = new QuickCreateHost();
  readonly la = inject(LookupAddService);
  readonly lookupAdd = new LookupAddHost();
  newPaymentMethod(text: string): void {
    this.lookupAdd.start('PAYMENT_METHOD', 'payment mode', text, rec => { this.paymentMethods.set([...this.paymentMethods(), rec]); this.receiptForm.get('paymentMethod')?.setValue(rec.code); });
  }

  newCustomer(text: string): void {
    this.quick.start('customer', text, rec => { PickerService.merge(this.customers, [rec]); this.receiptForm.get('customer.id')?.setValue(rec.id); });
  }

  bookings = signal<any[]>([]);
  /** Booking link: only the chosen customer's bookings (server search), never another customer's. */
  readonly bookingPick = {
    search: (q: string) => this.picker.bookings(q, Number(this.receiptForm?.getRawValue()?.customer?.id) || null).subscribe(r => PickerService.merge(this.bookings, r)),
    resolve: (id: unknown) => this.picker.byId('bookings', id).subscribe(x => x && PickerService.merge(this.bookings, [x]))
  };
  paymentMethods = signal<any[]>([]);

  // Selected customer ID for ledger lookup (set after customers load)
  selectedCustomerId = signal<number>(0);
  selectedCustomerControl = new FormControl<number | ''>('');
  
  get customerOptions(): FfSelectOption[] {
    return [{ label: '-- Choose Customer --', value: '' }, ...activeOrSelected(this.customers(), this.receiptForm?.getRawValue()?.customer?.id).map(customer => ({ label: customer.name, value: customer.id }))];
  }
  get ledgerCustomerOptions(): FfSelectOption[] {
    return this.customers().map(customer => ({ label: customer.name, value: customer.id }));
  }
  get bookingOptions(): FfSelectOption[] {
    return [{ label: '-- Optional / General --', value: '' }, ...this.bookings()
      .filter(b => {
        const raw = this.receiptForm?.getRawValue();
        if (String(b.id) === String(raw?.booking?.id)) return true;   // keep the saved link visible
        const cid = raw?.customer?.id;
        return !!cid && String(b.customer?.id) === String(cid) && !['REJECTED', 'CANCELLED'].includes(b.status);
      })
      .map(booking => ({ label: booking.bookingNumber || booking.code, value: booking.id }))];
  }
  get paymentMethodOptions(): FfSelectOption[] {
    return this.paymentMethods().length > 0
      ? this.paymentMethods().map(pm => ({ label: pm.name, value: pm.code }))
      : [{ label: 'CASH', value: 'CASH' }, { label: 'UPI', value: 'UPI' }, { label: 'BANK TRANSFER', value: 'BANK_TRANSFER' }];
  }

  // Forms
  receiptForm!: FormGroup;

  ngOnInit() {
    this.selectedCustomerControl.valueChanges.subscribe(customerId => this.onCustomerChange(customerId));
    
    // Subscribe to filter changes
    this.searchControl.valueChanges.subscribe(() => this.applyFilters());
    this.customerFilterControl.valueChanges.subscribe(() => this.applyFilters());
    this.statusControl.valueChanges.subscribe(() => this.applyFilters());
    this.paymentMethodControl.valueChanges.subscribe(() => this.applyFilters());
    this.fromDateControl.valueChanges.subscribe(() => this.applyFilters());
    this.toDateControl.valueChanges.subscribe(() => this.applyFilters());

    this.initForm();
    this.loadReceipts();
    this.loadDropdownData();
  }

  loadDropdownData() {
    this.masterService.getLookupList(this.companyId, 'PAYMENT_METHOD').subscribe(res => {
      if (res.success && res.data) {
        this.paymentMethods.set(res.data);
      }
    });
    this.masterService.getMasters<any>('customers', this.companyId, { size: 100 }).subscribe(res => {
      if (res.success && res.data) {
        this.customers.set(res.data.content || res.data);
        if (res.data.content && res.data.content.length > 0) {
          const firstCustId = res.data.content[0].id;
          this.selectedCustomerId.set(firstCustId);
          this.selectedCustomerControl.setValue(firstCustId, { emitEvent: false });
          this.loadLedger();
          this.paymentMgmtService.getCustomerPaymentHistory(firstCustId).subscribe(histRes => {
            if (histRes.success && histRes.data) {
              this.paymentHistorySummary.set(histRes.data);
            }
          });
        }
      }
    });
    this.masterService.getMasters<any>('bookings', this.companyId, { size: 100 }).subscribe(res => {
      if (res.success && res.data) {
        this.bookings.set(res.data.content || res.data);
      }
    });
  }

  outstandingInvoices = signal<any[]>([]);

  initForm() {
    this.receiptForm = this.fb.group({
      customer: this.fb.group({
        id: ['', Validators.required]
      }),
      booking: this.fb.group({
        id: ['']
      }),
      amountReceived: [0, [Validators.required, Validators.min(1)]],
      advanceAmount: [0, [Validators.required, Validators.min(0)]],
      paymentMethod: ['CASH', Validators.required],
      referenceNumber: [''],
      remarks: [''],
      allocations: this.fb.array([])
    });

    // Listen to customer changes to load outstanding invoices
    this.receiptForm.get('customer.id')?.valueChanges.subscribe(custId => {
      if (custId) {
        this.loadOutstanding(+custId);
      } else {
        this.outstandingInvoices.set([]);
        this.clearAllocations();
      }
    });

    // Recalculate advance amount whenever amountReceived changes
    this.receiptForm.get('amountReceived')?.valueChanges.subscribe(() => { if (!this.manualAlloc) this.autoAllocate(false); this.recalculateAdvance(); });
  }

  get allocationsFormArray(): FormArray {
    return this.receiptForm.get('allocations') as FormArray;
  }

  clearAllocations() {
    this.allocationsFormArray.clear();
    this.recalculateAdvance();
  }

  loadOutstanding(customerId: number) {
    this.loadReadyForBilling(customerId);
    if (!customerId) {
      this.outstandingInvoices.set([]);
      this.clearAllocations();
      return;
    }
    this.paymentMgmtService.getOutstandingInvoices(customerId).subscribe(res => {
      if (res.success && res.data) {
        this.outstandingInvoices.set(res.data);
        this.buildAllocationControls();
      }
    });
  }

  buildAllocationControls() {
    this.clearAllocations();
    this.outstandingInvoices().forEach(inv => {
      const outstanding = inv.netAmount - (inv.paidAmount || 0);
      this.allocationsFormArray.push(this.fb.group({
        invoiceId: [inv.id],
        invoiceNumber: [inv.invoiceNumber],
        netAmount: [inv.netAmount],
        outstandingAmount: [outstanding],
        amount: [0, [Validators.min(0), Validators.max(outstanding)]],
        selected: [false]
      }));
    });

    // Listen to allocation changes
    this.allocationsFormArray.valueChanges.subscribe(() => {
      this.recalculateAdvance();
    });
    // A user edit of any allocation stops the automatic oldest-first fill (their split is never overwritten).
    this.manualAlloc = false;
    this.allocationsFormArray.controls.forEach(c => {
      c.get('amount')?.valueChanges.subscribe(() => { this.manualAlloc = true; });
      c.get('selected')?.valueChanges.subscribe(() => { this.manualAlloc = true; });
    });
    this.autoAllocate(false);
  }

  /** True once the user changed an allocation by hand. */
  private manualAlloc = false;

  /** Amount received → oldest outstanding invoices first (the usual way customers pay); the rest stays as advance. */
  autoAllocate(userAsked: boolean): void {
    if (userAsked) this.manualAlloc = false;
    let left = Math.round(Number(this.receiptForm.get('amountReceived')?.value || 0) * 100) / 100;
    const byAge = this.allocationsFormArray.controls
      .map(c => ({ c, inv: this.outstandingInvoices().find(i => i.id === c.get('invoiceId')?.value) }))
      .sort((a, b) => String(a.inv?.invoiceDate || '').localeCompare(String(b.inv?.invoiceDate || '')) || Number(a.inv?.id || 0) - Number(b.inv?.id || 0));
    for (const { c } of byAge) {
      const due = Math.round(Number(c.get('outstandingAmount')?.value || 0) * 100) / 100;
      const amt = Math.max(0, Math.min(due, left));
      left = Math.round((left - amt) * 100) / 100;
      c.get('amount')?.setValue(amt, { emitEvent: false });
      c.get('selected')?.setValue(amt > 0, { emitEvent: false });
    }
    this.allocationsFormArray.updateValueAndValidity({ emitEvent: false });
    this.recalculateAdvance();
  }

  recalculateAdvance() {
    const amountReceived = this.receiptForm.get('amountReceived')?.value || 0;
    let totalAllocated = 0;
    this.allocationsFormArray.controls.forEach(control => {
      if (control.get('selected')?.value) {
        totalAllocated += control.get('amount')?.value || 0;
      }
    });

    const advance = amountReceived - totalAllocated;
    this.receiptForm.get('advanceAmount')?.setValue(advance >= 0 ? advance : 0, { emitEvent: false });
  }

  get totalAllocated(): number {
    let total = 0;
    this.allocationsFormArray.controls.forEach(control => {
      if (control.get('selected')?.value) {
        total += control.get('amount')?.value || 0;
      }
    });
    return total;
  }

  get remainingUnallocated(): number {
    const amountReceived = this.receiptForm.get('amountReceived')?.value || 0;
    return amountReceived - this.totalAllocated;
  }

  toggleInvoiceSelection(index: number) {
    const group = this.allocationsFormArray.at(index);
    const isSelected = group.get('selected')?.value;
    if (isSelected) {
      const outstanding = group.get('outstandingAmount')?.value || 0;
      const unallocated = this.remainingUnallocated;
      const autoAmount = Math.max(0, Math.min(outstanding, unallocated));
      group.get('amount')?.setValue(autoAmount);
    } else {
      group.get('amount')?.setValue(0);
    }
    this.recalculateAdvance();
  }


  loadReceipts() {
    this.loading.set(true);
    const params: any = {
      page: this.page(),
      size: this.pageSize()
    };
    if (this.searchControl.value) params.search = this.searchControl.value;
    if (this.statusControl.value) params.status = this.statusControl.value;
    if (this.paymentMethodControl.value) params.paymentMethod = this.paymentMethodControl.value;
    if (this.customerFilterControl.value) params.customerId = this.customerFilterControl.value;
    if (this.fromDateControl.value) params.fromDate = this.fromDateControl.value;
    if (this.toDateControl.value) params.toDate = this.toDateControl.value;

    this.paymentMgmtService.getReceipts(params).subscribe({
      next: res => {
        if (res.success && res.data) {
          this.receipts.set(res.data.content || res.data);
          this.totalElements.set(res.data.totalElements || (res.data.content || res.data).length);
        }
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      }
    });
  }

  loadLedger() {
    if (!this.selectedCustomerId()) {
      this.ledgerEntries.set([]);
      return;
    }
    this.paymentMgmtService.getCustomerLedger(this.selectedCustomerId()).subscribe(res => {
      if (res.success && res.data) {
        this.ledgerEntries.set(res.data);
      }
    });
  }

  downloadLedgerPdf() {
    const customerId = this.selectedCustomerId();
    if (!customerId) {
      this.notify.error('Please select a customer profile first');
      return;
    }
    this.paymentMgmtService.downloadCustomerLedgerPdf(customerId).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `customer_ledger_${customerId}.pdf`;
        a.click();
        window.URL.revokeObjectURL(url);
        this.notify.success('Customer Ledger PDF downloaded successfully');
      },
      error: () => this.notify.error('Failed to download Customer Ledger PDF')
    });
  }

  downloadLedgerCsv() {
    const customerId = this.selectedCustomerId();
    if (!customerId) {
      this.notify.error('Please select a customer profile first');
      return;
    }
    this.paymentMgmtService.downloadCustomerLedgerCsv(customerId).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `customer_ledger_${customerId}.csv`;
        a.click();
        window.URL.revokeObjectURL(url);
        this.notify.success('Customer Ledger CSV exported successfully');
      },
      error: () => this.notify.error('Failed to export Customer Ledger CSV')
    });
  }

  printLedger() {
    const customerId = this.selectedCustomerId();
    if (!customerId) {
      this.notify.error('Please select a customer profile first');
      return;
    }
    this.paymentMgmtService.getCustomerLedgerPrintData(customerId).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          const printWindow = window.open('', '_blank');
          if (printWindow) {
            printWindow.document.write(this.buildLedgerPrintHtml(res.data));
            printWindow.document.close();
            printWindow.focus();
            setTimeout(() => {
              printWindow.print();
            }, 300);
          }
        } else {
          this.notify.error('Failed to load ledger print data');
        }
      },
      error: () => this.notify.error('Failed to load ledger print data')
    });
  }

  private buildLedgerPrintHtml(data: any): string {
    const itemsHtml = (data.items || []).map((item: any, index: number) => `
      <tr>
        <td style="padding: 8px; border: 1px solid #e5e7eb; text-align: center;">${index + 1}</td>
        <td style="padding: 8px; border: 1px solid #e5e7eb;">${item.transactionDate ? new Date(item.transactionDate).toLocaleString() : ''}</td>
        <td style="padding: 8px; border: 1px solid #e5e7eb; font-weight: bold;">${item.transactionType || 'Adjustment'}</td>
        <td style="padding: 8px; border: 1px solid #e5e7eb;">${item.remarks || ''}</td>
        <td style="padding: 8px; border: 1px solid #e5e7eb; text-align: right; color: #b91c1c;">₹${(item.debitAmount || 0).toFixed(2)}</td>
        <td style="padding: 8px; border: 1px solid #e5e7eb; text-align: right; color: #047857;">₹${(item.creditAmount || 0).toFixed(2)}</td>
        <td style="padding: 8px; border: 1px solid #e5e7eb; text-align: right; font-weight: bold;">₹${(item.runningBalance || 0).toFixed(2)}</td>
      </tr>
    `).join('');

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Customer Ledger Statement — ${data.customerName}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; color: #111827; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 16px; }
          .company { font-size: 14px; }
          .company h2 { margin: 0 0 4px 0; color: #1e3a8a; font-size: 18px; }
          .title { text-align: center; font-size: 20px; font-weight: bold; color: #1e3a8a; margin: 16px 0; }
          .meta-grid { display: flex; gap: 20px; margin-bottom: 20px; }
          .meta-card { flex: 1; background: #f9fafb; border: 1px solid #e5e7eb; padding: 12px; border-radius: 6px; font-size: 12px; }
          .meta-card h3 { margin: 0 0 8px 0; color: #1e3a8a; font-size: 13px; text-transform: uppercase; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 20px; }
          th { background: #1e3a8a; color: white; padding: 8px; border: 1px solid #1e3a8a; text-align: left; }
          .summary-card { width: 320px; background: #f9fafb; border: 1px solid #e5e7eb; padding: 12px; border-radius: 6px; margin-left: auto; font-size: 12px; }
          .summary-row { display: flex; justify-content: space-between; padding: 4px 0; }
          .grand-total { font-weight: bold; font-size: 14px; color: #1e3a8a; border-top: 2px solid #1e3a8a; padding-top: 6px; margin-top: 6px; }
          @media print { body { margin: 0; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="company">
            <h2>${data.companyName || 'TRANSAFLOW TRANSPORT ERP'}</h2>
            <div>${data.companyAddress || ''}</div>
            <div>Phone: ${data.companyPhone || ''} | Email: ${data.companyEmail || ''}</div>
            <div>GSTIN: <strong>${data.companyGSTIN || 'N/A'}</strong></div>
          </div>
          <div style="text-align: right; font-size: 12px;">
            <div style="font-weight: bold; color: #1e3a8a;">BRANCH DETAILS</div>
            <div>${data.branchName || ''}</div>
            <div>${data.branchAddress || ''}</div>
          </div>
        </div>

        <div class="title">CUSTOMER LEDGER STATEMENT</div>

        <div class="meta-grid">
          <div class="meta-card">
            <h3>Customer Account Info</h3>
            <div><strong>${data.customerName || 'N/A'}</strong></div>
            <div>Code: ${data.customerCode || 'N/A'}</div>
            <div>Address: ${data.customerAddress || 'N/A'}</div>
            <div>GSTIN: <strong>${data.customerGSTIN || 'N/A'}</strong></div>
          </div>
          <div class="meta-card">
            <h3>Account Summary</h3>
            <div>Opening Balance: ₹${(data.openingBalance || 0).toFixed(2)}</div>
            <div>Total Billed (Debit): ₹${(data.totalDebit || 0).toFixed(2)}</div>
            <div>Total Paid (Credit): ₹${(data.totalCredit || 0).toFixed(2)}</div>
            <div>Closing Balance: <strong>₹${(data.closingBalance || 0).toFixed(2)}</strong></div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 5%; text-align: center;">#</th>
              <th>Date & Time</th>
              <th>Transaction Type</th>
              <th>Remarks / Description</th>
              <th style="text-align: right;">Debit (Owed)</th>
              <th style="text-align: right;">Credit (Paid)</th>
              <th style="text-align: right;">Balance</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <div class="summary-card">
          <div class="summary-row"><span>Opening Balance:</span><span>₹${(data.openingBalance || 0).toFixed(2)}</span></div>
          <div class="summary-row"><span>Total Debit:</span><span>₹${(data.totalDebit || 0).toFixed(2)}</span></div>
          <div class="summary-row"><span>Total Credit:</span><span>₹${(data.totalCredit || 0).toFixed(2)}</span></div>
          <div class="summary-row grand-total"><span>Closing Balance:</span><span>₹${(data.closingBalance || 0).toFixed(2)}</span></div>
        </div>
      </body>
      </html>
    `;
  }

  onCustomerChange(custId: any) {
    this.selectedCustomerId.set(+custId);
    this.loadLedger();
    if (custId) {
      this.paymentMgmtService.getCustomerPaymentHistory(+custId).subscribe(res => {
        if (res.success && res.data) {
          this.paymentHistorySummary.set(res.data);
        }
      });
    } else {
      this.paymentHistorySummary.set(null);
    }
  }

  // Phase 35 Reporting & Audit Trail detail loading
  viewReceiptDetails(receiptId: number) {
    this.loading.set(true);
    this.paymentMgmtService.getCustomerReceiptDetails(receiptId).subscribe({
      next: res => {
        if (res.success && res.data) {
          this.selectedReceiptDetail.set(res.data);
          this.showDetailView.set(true);
          this.auditTrail.set(res.data.auditTimeline || []);
        }
        this.loading.set(false);
      },
      error: err => {
        this.loading.set(false);
        this.notify.error(err.error?.message || 'Failed to load receipt details');
      }
    });
  }

  closeDetailView() {
    this.selectedReceiptDetail.set(null);
    this.showDetailView.set(false);
    this.auditTrail.set([]);
  }

  applyFilters() {
    this.page.set(0);
    this.loadReceipts();
  }

  clearFilters() {
    this.searchControl.setValue('', { emitEvent: false });
    this.customerFilterControl.setValue('', { emitEvent: false });
    this.statusControl.setValue('', { emitEvent: false });
    this.paymentMethodControl.setValue('', { emitEvent: false });
    this.fromDateControl.setValue('', { emitEvent: false });
    this.toDateControl.setValue('', { emitEvent: false });
    this.page.set(0);
    this.loadReceipts();
  }

  onPageChange(newPage: number) {
    this.page.set(newPage);
    this.loadReceipts();
  }

  openAddReceipt() {
    this.editingReceipt.set(null);
    this.receiptForm.reset({ paymentMethod: 'CASH', amountReceived: 0, advanceAmount: 0 });
    this.showEditor.set(true);
  }

  openEditReceipt(receipt: CustomerReceipt) {
    this.editingReceipt.set(receipt);
    this.receiptForm.patchValue({
      customer: { id: receipt.customer?.id },
      booking: { id: receipt.booking?.id || '' },
      amountReceived: receipt.amountReceived,
      advanceAmount: receipt.advanceAmount,
      paymentMethod: receipt.paymentMethod,
      referenceNumber: receipt.referenceNumber,
      remarks: receipt.remarks
    });
    this.showEditor.set(true);
  }

  saveReceipt() {
    if (this.receiptForm.invalid || this.loading()) return;

    this.loading.set(true);
    const val = this.receiptForm.getRawValue();
    const receiptObj = this.editingReceipt();

    if (!val.booking?.id) val.booking = null;

    if (receiptObj && receiptObj.id) {
      this.paymentMgmtService.updateReceipt(receiptObj.id, val).subscribe({
        next: () => {
          this.loading.set(false);
          this.notify.success('Receipt voucher updated successfully');
          this.loadReceipts();
          this.loadLedger();
          this.showEditor.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.notify.error(err.error?.message || 'Failed to update receipt voucher');
        }
      });
    } else {
      const activeAllocations = this.allocationsFormArray.controls
        .filter(control => control.get('selected')?.value && (control.get('amount')?.value > 0))
        .map(control => ({
          invoiceId: control.get('invoiceId')?.value,
          amount: control.get('amount')?.value
        }));

      if (this.remainingUnallocated < 0) {
        this.notify.error('Total allocation cannot exceed received amount.');
        this.loading.set(false);
        return;
      }

      const payload = {
        customerId: val.customer.id,
        bookingId: val.booking?.id || null,
        receiptDate: val.receiptDate || new Date().toISOString().substring(0, 10),
        amountReceived: val.amountReceived,
        advanceAmount: this.remainingUnallocated,
        paymentMethod: val.paymentMethod,
        referenceNumber: val.referenceNumber,
        remarks: val.remarks,
        allocations: activeAllocations
      };

      this.paymentMgmtService.createReceipt(payload as any).subscribe({
        next: () => {
          this.loading.set(false);
          this.notify.success('Receipt created successfully as Draft.');
          this.loadReceipts();
          this.loadLedger();
          this.showEditor.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.notify.error(err.error?.message || 'Failed to record receipt voucher');
        }
      });
    }
  }


  deleteReceipt(receipt: CustomerReceipt) {
    if (!receipt.id) return;

    const dialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        title: 'Delete Receipt Voucher',
        message: `Are you sure you want to remove receipt voucher: ${receipt.receiptNumber}?`,
        type: 'danger'
      }
    });

    dialogRef.afterClosed().subscribe(confirmed => {
      if (confirmed && receipt.id) {
        this.paymentMgmtService.deleteReceipt(receipt.id).subscribe({
          next: () => {
            this.notify.success('Receipt voucher deleted successfully');
            this.loadReceipts();
            this.loadLedger();
          },
          error: () => this.notify.error('Failed to delete receipt voucher')
        });
      }
    });
  }

  cancelReceipt(receipt: CustomerReceipt) {
    if (!receipt.id) return;
    if (receipt.status === 'CANCELLED') {
      this.notify.error('Receipt is already cancelled.');
      return;
    }

    const title = receipt.status === 'DRAFT' ? 'Cancel Draft Receipt' : 'Cancel & Reverse Receipt';
    const message = receipt.status === 'DRAFT' 
      ? `Are you sure you want to cancel draft receipt: ${receipt.receiptNumber}?`
      : `Are you sure you want to cancel receipt: ${receipt.receiptNumber}? This will reverse all invoice allocations, ledger entries, and journal vouchers associated with this receipt.`;

    const dialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        title,
        message,
        type: 'danger'
      }
    });

    dialogRef.afterClosed().subscribe(confirmed => {
      if (confirmed && receipt.id) {
        this.loading.set(true);
        this.paymentMgmtService.cancelCustomerReceipt(receipt.id).subscribe({
          next: () => {
            this.loading.set(false);
            if (receipt.status === 'DRAFT') {
              this.notify.success('Draft receipt cancelled.');
            } else {
              this.notify.success('Receipt cancelled and payment reversed successfully.');
            }
            this.loadReceipts();
            this.loadLedger();
            const custId = this.receiptForm.get('customer.id')?.value;
            if (custId) {
              this.loadOutstanding(+custId);
            }
          },
          error: (err) => {
            this.loading.set(false);
            this.notify.error(err.error?.message || 'Failed to cancel receipt');
          }
        });
      }
    });
  }

  approveReceipt(receipt: CustomerReceipt) {
    if (!receipt.id) return;
    if (receipt.status === 'APPROVED') {
      this.notify.error('Receipt is already approved.');
      return;
    }
    if (receipt.status === 'CANCELLED') {
      this.notify.error('Cancelled receipt cannot be approved.');
      return;
    }

    const dialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        title: 'Approve Customer Receipt',
        message: 'Are you sure you want to approve this receipt? Once approved, accounting entries and invoice allocation will be posted and the receipt cannot be edited.',
        type: 'confirm'
      }
    });

    dialogRef.afterClosed().subscribe(confirmed => {
      if (confirmed && receipt.id) {
        this.loading.set(true);
        this.paymentMgmtService.approveCustomerReceipt(receipt.id).subscribe({
          next: () => {
            this.loading.set(false);
            this.notify.success('Receipt approved and payment posted successfully.');
            this.loadReceipts();
            this.loadLedger();
            const custId = this.receiptForm.get('customer.id')?.value;
            if (custId) {
              this.loadOutstanding(+custId);
            }
          },
          error: (err) => {
            this.loading.set(false);
            this.notify.error(err.error?.message || 'Failed to approve receipt');
          }
        });
      }
    });
  }

  previewReceipt(receipt: any) {
    if (!receipt || !receipt.id) return;
    this.loading.set(true);
    this.paymentMgmtService.getCustomerReceiptPrintData(receipt.id).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success && res.data) {
          this.printData.set(res.data);
          this.showPrintPreview.set(true);
        } else {
          this.notify.error('Failed to load print preview data');
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.notify.error(err.error?.message || 'Failed to load print preview');
      }
    });
  }

  printReceipt(receipt: any) {
    if (!receipt || !receipt.id) return;
    this.loading.set(true);
    this.paymentMgmtService.getCustomerReceiptPrintData(receipt.id).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          this.printData.set(res.data);
          
          // Fetch print history to determine print vs reprint
          this.paymentMgmtService.getCustomerReceiptPrintHistory(receipt.id).subscribe({
            next: (histRes) => {
              const hasPrintedBefore = histRes.success && histRes.data && histRes.data.events.some((e: any) => e.format === 'PRINT');
              const eventType = hasPrintedBefore ? 'REPRINT' : 'PRINT';
              
              this.paymentMgmtService.recordCustomerReceiptPrintEvent(receipt.id, eventType, 'PRINT').subscribe({
                next: () => {
                  this.loading.set(false);
                  
                  // Trigger browser print
                  setTimeout(() => {
                    const printContent = document.getElementById('printable-receipt-area');
                    if (printContent) {
                      const printWindow = window.open('about:blank', 'PrintWindow_' + new Date().getTime(), 'left=100,top=100,width=800,height=900');
                      if (printWindow) {
                        printWindow.document.write(`
                          <html>
                            <head>
                              <title>Print Customer Receipt - ${res.data.receiptNumber}</title>
                              <style>
                                body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; padding: 20px; color: #111827; }
                                .cancelled-banner { color: #dc2626; font-size: 20px; font-weight: bold; text-align: center; margin-bottom: 20px; text-transform: uppercase; border: 2px solid #dc2626; padding: 10px; }
                                .draft-banner { color: #d97706; font-size: 18px; font-weight: bold; text-align: center; margin-bottom: 20px; border: 2px solid #d97706; padding: 10px; }
                                .header-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                                .header-table td { vertical-align: top; }
                                .title { font-size: 20px; font-weight: bold; color: #1e3a8a; text-align: center; margin: 20px 0; }
                                .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                                .meta-table td { padding: 6px; border: 1px solid #e5e7eb; font-size: 13px; }
                                .meta-table td.label { font-weight: bold; background-color: #f9fafb; width: 25%; }
                                .summary-container { display: flex; justify-content: space-between; margin-bottom: 20px; gap: 15px; }
                                .summary-card { flex: 1; background-color: #f3f4f6; padding: 15px; border-radius: 4px; text-align: center; border: 1px solid #e5e7eb; }
                                .summary-card .label { font-size: 11px; font-weight: bold; color: #4b5563; margin-bottom: 5px; text-transform: uppercase; }
                                .summary-card .value { font-size: 18px; font-weight: bold; color: #1e3a8a; }
                                .allocations-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                                .allocations-table th { background-color: #1e3a8a; color: white; padding: 8px; font-size: 12px; font-weight: bold; border: 1px solid #1e3a8a; }
                                .allocations-table td { padding: 8px; border: 1px solid #e5e7eb; font-size: 12px; }
                                .acct-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                                .acct-table th { background-color: #1e3a8a; color: white; padding: 8px; font-size: 12px; font-weight: bold; border: 1px solid #1e3a8a; }
                                .acct-table td { padding: 8px; border: 1px solid #e5e7eb; font-size: 12px; }
                                .footer-table { width: 100%; border-collapse: collapse; margin-top: 30px; font-size: 12px; border-top: 1px solid #e5e7eb; padding-top: 10px; }
                                .footer-table td { vertical-align: top; padding-top: 10px; }
                                @media print {
                                  body { padding: 0; }
                                }
                              </style>
                            </head>
                            <body>
                              <div class="receipt-container">
                                ${printContent.innerHTML}
                              </div>
                              <script>
                                window.onload = function() {
                                  window.print();
                                  window.close();
                                };
                              </script>
                            </body>
                          </html>
                        `);
                        printWindow.document.close();
                      }
                    }
                  }, 200);
                },
                error: (err) => {
                  this.loading.set(false);
                  this.notify.error('Failed to log print audit record');
                }
              });
            },
            error: () => {
              this.loading.set(false);
              this.notify.error('Failed to fetch print history context');
            }
          });
        } else {
          this.loading.set(false);
          this.notify.error('Failed to load printable data');
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.notify.error(err.error?.message || 'Failed to print customer receipt');
      }
    });
  }

  exportReceiptPdf(receipt: any) {
    if (!receipt || !receipt.id) return;
    this.loading.set(true);

    // Fetch history first to determine PDF_EXPORT vs REPRINT
    this.paymentMgmtService.getCustomerReceiptPrintHistory(receipt.id).subscribe({
      next: (histRes) => {
        const hasExportedBefore = histRes.success && histRes.data && histRes.data.events.some((e: any) => e.format === 'PDF');
        const eventType = hasExportedBefore ? 'REPRINT' : 'PDF_EXPORT';

        this.paymentMgmtService.recordCustomerReceiptPrintEvent(receipt.id, eventType, 'PDF').subscribe({
          next: () => {
            this.paymentMgmtService.downloadCustomerReceiptPdf(receipt.id).subscribe({
              next: (blob) => {
                this.loading.set(false);
                const url = window.URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `receipt_${receipt.receiptNumber}.pdf`;
                link.click();
                window.URL.revokeObjectURL(url);
                this.notify.success('PDF file downloaded successfully');
              },
              error: (err) => {
                this.loading.set(false);
                this.notify.error('Failed to download PDF document from server');
              }
            });
          },
          error: (err) => {
            this.loading.set(false);
            this.notify.error('Failed to register PDF export audit trail');
          }
        });
      },
      error: () => {
        this.loading.set(false);
        this.notify.error('Failed to load print history metadata');
      }
    });
  }

  openPrintHistory(receipt: any) {
    if (!receipt || !receipt.id) return;
    this.loading.set(true);
    this.paymentMgmtService.getCustomerReceiptPrintHistory(receipt.id).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success && res.data) {
          this.printHistory.set(res.data);
          this.showPrintHistory.set(true);
        } else {
          this.notify.error('Failed to load reprint metrics');
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.notify.error(err.error?.message || 'Failed to open reprint history');
      }
    });
  }

  // Phase 37 Dashboard Methods
  toggleDashboard() {
    this.activeTab.set('dashboard');
    this.showDashboard.set(true);
    this.refreshDashboard();
  }

  refreshDashboard() {
    this.loadSettlementDashboard();
  }

  // ---------------- Settlement dashboard helpers
  dashPreset = signal<string>('all');
  agingBucketFilter = signal<string>('');
  dashCustomerSearch = signal<string>('');

  private isoDate(d: Date): string {
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  setDashPreset(kind: string): void {
    const now = new Date();
    let from: Date | null = null;
    let to: Date | null = now;
    if (kind === 'month') from = new Date(now.getFullYear(), now.getMonth(), 1);
    if (kind === 'last-month') { from = new Date(now.getFullYear(), now.getMonth() - 1, 1); to = new Date(now.getFullYear(), now.getMonth(), 0); }
    if (kind === 'fy') from = new Date(now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1, 3, 1);
    if (kind === 'all') { from = null; to = null; }
    this.dashboardFromDateControl.setValue(from ? this.isoDate(from) : '' as any, { emitEvent: false });
    this.dashboardToDateControl.setValue(to ? this.isoDate(to) : '' as any, { emitEvent: false });
    this.dashPreset.set(kind);
    this.refreshDashboard();
  }

  readonly BUCKETS = [
    { key: 'CURRENT', label: 'Not yet due', field: 'currentAmount' },
    { key: '1_30', label: '1–30 days', field: 'days1To30' },
    { key: '31_60', label: '31–60 days', field: 'days31To60' },
    { key: '61_90', label: '61–90 days', field: 'days61To90' },
    { key: '91_180', label: '91–180 days', field: 'days91To180' },
    { key: 'ABOVE_180', label: 'Over 180 days', field: '' }
  ];

  agingBuckets(a: any): { key: string; label: string; amount: number }[] {
    return this.BUCKETS.map(b => ({
      key: b.key, label: b.label,
      amount: b.key === 'ABOVE_180' ? Number(a.days181To365 || 0) + Number(a.above365 || 0) : Number(a[b.field] || 0)
    }));
  }

  bucketLabel(key: string): string {
    return this.BUCKETS.find(b => b.key === key)?.label || key;
  }

  overdueTotal(): number {
    const a = this.agingSummary();
    if (!a) return 0;
    return Number(a.totalOutstanding || 0) - Number(a.currentAmount || 0);
  }

  owingCustomers(): any[] {
    const q = this.dashCustomerSearch().trim().toLowerCase();
    return (this.customerOutstanding() || []).filter((c: any) => !q || String(c.customerName || '').toLowerCase().includes(q)
      || String(c.customerCode || '').toLowerCase().includes(q));
  }

  visibleAgingInvoices(): any[] {
    const f = this.agingBucketFilter();
    return (this.agingInvoices() || []).filter((i: any) => !f
      || (f === 'ABOVE_180' ? (i.agingBucket === '181_365' || i.agingBucket === 'ABOVE_365') : i.agingBucket === f));
  }

  receiveFrom(c: any): void {
    this.openAddReceipt();
    this.receiptForm.patchValue({ customer: { id: c.customerId }, amountReceived: Number(c.totalOutstanding || 0) } as any);
  }

  openLedgerFor(c: any): void {
    this.selectedCustomerId.set(c.customerId);
    this.activeTab.set('ledger');
    this.loadLedger();
  }

  applyAdvance(c: any): void {
    this.appConfirm.ask({ title: 'Apply Advance', message: `Apply ₹${Number(c.totalAdvance).toFixed(2)} advance of ${c.customerName} to their oldest open invoices?`, type: 'primary', confirmText: 'Apply', confirmIcon: 'done_all' }, () => {
      this.paymentMgmtService.applyCustomerAdvance(c.customerId).subscribe({
        next: (r: any) => { this.notify.success(r?.message || 'Advance applied'); this.refreshDashboard(); },
        error: (e: any) => this.notify.error(e?.error?.errors?.[0] || e?.error?.message || 'Could not apply advance')
      });
    });
  }

  loadSettlementDashboard() {
    this.dashboardLoading.set(true);
    this.dashboardError.set(null);
    const period: any = {};
    if (this.dashboardFromDateControl.value) period.fromDate = this.dashboardFromDateControl.value;
    if (this.dashboardToDateControl.value) period.toDate = this.dashboardToDateControl.value;
    this.paymentMgmtService.getReceiptSettlementDashboard(period).subscribe({
      next: (res) => {
        if (res.success && res.data) {
          const d = res.data;
          this.settlementSummary.set(d.summary);
          this.agingSummary.set(d.agingSummary);
          this.customerOutstanding.set(d.topOutstandingCustomers || []);
          this.agingInvoices.set(d.agingInvoices || []);
          this.recentApprovedReceipts.set(d.recentApprovedReceipts || []);
          this.reconciliationRows.set(d.reconciliationSummary || []);
          this.paymentPerformance.set(d.paymentPerformance || []);
        } else {
          this.dashboardError.set(res.message || 'Could not load the settlement figures.');
        }
        this.dashboardLoading.set(false);
      },
      error: (err) => {
        this.dashboardError.set(err.message || 'Error occurred while loading dashboard.');
        this.dashboardLoading.set(false);
      }
    });
  }












  private loadReadyForBilling(customerId: number | null): void {
    if (this.rbCustomer !== customerId) this.rbDraft.set(null);
    this.rbCustomer = customerId || null;
    this.readyBilling.set(null);
    if (!customerId || this.editingReceipt()) return;
    const upTo = String(this.receiptForm?.get('receiptDate')?.value || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    this.rbHttp.get<any>('/api/v1/invoices/billable-lines', { params: { customerId, upTo } }).subscribe({
      next: r => {
        if (this.rbCustomer !== customerId) return;
        const lines: any[] = r?.data?.lines || [];
        let amount = 0;
        for (const l of lines) {
          const taxable = Number(l.quantity || 0) * (Number(l.rate || 0) + Number(l.freightCharges || 0) + Number(l.loadingCharges || 0) + Number(l.royalty || 0))
            + Number(l.transportAmount || 0);
          amount += taxable * (1 + Number(l.gstPercentage || 0) / 100);
        }
        const tripIds = [...new Set(lines.map(l => Number(l.tripId)))];
        this.readyBilling.set({ trips: tripIds.length, tripIds, amount: Math.round(amount * 100) / 100 });
      },
      error: () => this.readyBilling.set(null)
    });
  }

  /** Draft invoice for all ready trips (same as Invoices → Ready for billing). */
  createDraftFromReady(): void {
    const rb = this.readyBilling();
    if (!rb?.tripIds.length || this.rbBusy()) return;
    this.rbBusy.set(true);
    this.rbHttp.post<any>('/api/v1/invoices/from-trips', { tripIds: rb.tripIds }).subscribe({
      next: r => {
        this.rbBusy.set(false);
        const inv = r?.data;
        if (r?.success === false || !inv?.id) { this.notify.error(r?.errors?.[0] || r?.message || 'Could not create the invoice'); return; }
        this.rbDraft.set({ id: inv.id, number: inv.invoiceNumber || ('#' + inv.id) });
        this.notify.success(`Draft invoice ${inv.invoiceNumber || ''} created for ${rb.trips} trip(s).`);
        this.loadReadyForBilling(this.rbCustomer);
      },
      error: e => { this.rbBusy.set(false); this.notify.error(e?.error?.errors?.[0] || e?.error?.message || 'Could not create the invoice'); }
    });
  }

  shareReceiptWhatsApp(rct: any): void {
    const cust = rct?.customer;
    const phone = cust?.phone || this.customers().find((c: any) => c.id === cust?.id)?.phone;
    const lines = [
      `Payment Receipt: ${rct?.receiptNumber || '-'}`,
      `Date: ${rct?.receiptDate || '-'}`,
      cust?.name ? `Customer: ${cust.name}` : '',
      `Amount Received: ${formatInr(rct?.amountReceived)}`,
      rct?.paymentMethod ? `Mode: ${rct.paymentMethod}` : '',
      rct?.referenceNumber ? `Ref: ${rct.referenceNumber}` : '',
      `Thank you for your payment!`
    ].filter(Boolean);
    const hadPhone = openWhatsApp(phone, lines.join('\n'));
    if (!hadPhone) {
      this.notify.info('No phone number saved for this customer — pick the contact in WhatsApp.');
    }
  }

  /** Approve the new draft (normal permission rules) so this receipt can be allocated to it. */
  approveDraft(): void {
    const d = this.rbDraft();
    if (!d || this.rbBusy()) return;
    this.rbBusy.set(true);
    this.rbHttp.post<any>(`/api/v1/invoices/${d.id}/approve`, {}).subscribe({
      next: r => {
        this.rbBusy.set(false);
        if (r?.success === false) { this.notify.error(r?.errors?.[0] || r?.message || 'Could not approve'); return; }
        this.notify.success(`Invoice ${d.number} approved — it is now in the allocation list.`);
        this.rbDraft.set(null);
        if (this.rbCustomer) this.loadOutstanding(this.rbCustomer);
      },
      error: e => { this.rbBusy.set(false); this.notify.error(e?.error?.errors?.[0] || e?.error?.message || 'Approval needs an accounts / admin role. Approve it in Invoices.'); }
    });
  }
}

