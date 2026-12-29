import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { DashboardService, MaintenanceDueDashboardItem, MaintenanceDueDashboardResponse } from '../../services/dashboard.service';
import { AuthService } from '../../services/auth.service';
import { FeatureService } from '../../services/feature.service';
import { formatInr } from '../../shared/whatsapp';

interface ReminderAlert {
  id: string;
  level: 'danger' | 'warning';
  icon: string;
  title: string;
  detail: string;
  route: string;
  actionLabel: string;
}
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { FfStatusBadgeComponent, FfStatusColor } from '@ff/ui';

@Component({
    selector: 'app-dashboard',
    standalone: true,
    imports: [CommonModule, MatCardModule, MatButtonModule, MatMenuModule, FfStatusBadgeComponent],
    templateUrl: './dashboard.html',
    styles: [`
      :host {
        display: block;
        height: 100%;
        min-height: 0;
        overflow: hidden;
      }

      .dash-kpi {
        background-color: var(--ff-surface-card);
        border: 1px solid var(--ff-border-default);
        border-radius: 10px;
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        position: relative;
        overflow: hidden;
      }
      .dash-kpi--brand { border-left: 3px solid var(--ff-color-primary-600); }
      .dash-kpi--success { border-left: 3px solid var(--ff-color-success-500); }
      .dash-kpi--warning { border-left: 3px solid var(--ff-color-warning-500); }
      .dash-kpi--danger { border-left: 3px solid var(--ff-color-danger-500); }
      .dash-kpi--info { border-left: 3px solid var(--ff-color-info-500); }

      .dash-kpi-icon {
        width: 36px;
        height: 36px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .dash-kpi-icon--brand { background-color: var(--ff-color-primary-50); color: var(--ff-color-primary-600); }
      .dash-kpi-icon--success { background-color: var(--ff-color-success-50); color: var(--ff-color-success-500); }
      .dash-kpi-icon--warning { background-color: var(--ff-color-warning-50); color: var(--ff-color-warning-500); }
      .dash-kpi-icon--danger { background-color: var(--ff-color-danger-50); color: var(--ff-color-danger-500); }
      .dash-kpi-icon--info { background-color: var(--ff-color-info-50); color: var(--ff-color-info-500); }

      .dash-kpi-label {
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--ff-text-muted);
      }
      .dash-kpi-value {
        font-size: 28px;
        font-weight: 800;
        line-height: 1.15;
        font-variant-numeric: tabular-nums;
        color: var(--ff-text-primary);
      }
      /* Responsive: long amounts (₹12,34,56,789) wrap and scale instead of being cut off on phones / tablets. */
      .dash-kpi { min-width: 0; }
      .dash-kpi-value { overflow-wrap: anywhere; min-width: 0; }
      @media (max-width: 1023.98px) { .dash-kpi-value { font-size: clamp(1.15rem, 5.2vw, 1.6rem); } }
      .dash-kpi-sub {
        font-size: 10px;
        font-weight: 600;
        color: var(--ff-text-secondary);
      }
      .dash-kpi-pill {
        display: inline-flex;
        align-self: flex-start;
        font-size: 10px;
        font-weight: 700;
        padding: 0.125rem 0.5rem;
        border-radius: 9999px;
        background-color: var(--ff-color-danger-50);
        color: var(--ff-color-danger-500);
      }

      .dash-panel {
        background-color: var(--ff-surface-card);
        border: 1px solid var(--ff-border-default);
        border-radius: 10px;
        padding: 20px;
      }
      .dash-panel-title {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--ff-text-muted);
      }

      .dash-action {
        display: inline-flex;
        align-items: center;
        gap: 0.5rem;
        height: 40px;
        padding: 0 12px 0 6px;
        border-radius: 9999px;
        border: 1px solid var(--ff-border-default);
        background-color: var(--ff-surface-card);
        color: var(--ff-text-primary);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: background-color 120ms ease;
      }
      .dash-action:hover {
        background-color: var(--ff-surface-hover);
      }
      .dash-action-icon {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .dash-action-icon--brand { background-color: var(--ff-color-primary-50); color: var(--ff-color-primary-600); }
      .dash-action-icon--success { background-color: var(--ff-color-success-50); color: var(--ff-color-success-500); }
      .dash-action-icon--warning { background-color: var(--ff-color-warning-50); color: var(--ff-color-warning-500); }
      .dash-action-icon--danger { background-color: var(--ff-color-danger-50); color: var(--ff-color-danger-500); }
      .dash-action-icon--info { background-color: var(--ff-color-info-50); color: var(--ff-color-info-500); }

      .dash-feed-row {
        display: flex;
        align-items: flex-start;
        gap: 0.75rem;
        padding: 12px;
        border: 1px solid var(--ff-border-default);
        border-radius: 10px;
        background-color: var(--ff-surface-hover);
        border-left-width: 3px;
        border-left-style: solid;
      }
      .dash-feed-row--danger { border-left-color: var(--ff-color-danger-500); }
      .dash-feed-row--warning { border-left-color: var(--ff-color-warning-500); }
      .dash-feed-row--info { border-left-color: var(--ff-color-info-500); }
      .dash-feed-row--neutral { border-left-color: var(--ff-color-primary-600); }

      .dash-feed-chip {
        width: 32px;
        height: 32px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .dash-feed-chip--danger { background-color: var(--ff-color-danger-50); color: var(--ff-color-danger-500); }
      .dash-feed-chip--warning { background-color: var(--ff-color-warning-50); color: var(--ff-color-warning-500); }
      .dash-feed-chip--info { background-color: var(--ff-color-info-50); color: var(--ff-color-info-500); }
      .dash-feed-chip--brand { background-color: var(--ff-color-primary-50); color: var(--ff-color-primary-600); }
      .dash-feed-chip--success { background-color: var(--ff-color-success-50); color: var(--ff-color-success-500); }

      .dash-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
        padding: 1.5rem 1rem;
        text-align: center;
        font-size: 12px;
        color: var(--ff-text-muted);
      }
    `]
})
export class DashboardComponent implements OnInit {
  private dashboardService = inject(DashboardService);
  private authService = inject(AuthService);
  private router = inject(Router);

  activeRole = signal<string>('ADMIN');
  metrics = signal<any>(null);
  loading = signal<boolean>(false);
  loadError = signal<string | null>(null);

  readonly features = inject(FeatureService);

  notifications = signal<any[]>([]);
  activities = signal<any[]>([]);
  readyToBillCount = signal<number | null>(null);
  reminders = signal<ReminderAlert[]>([]);
  remindersLoading = signal<boolean>(false);

  readonly runningTripsCount = computed(() => {
    const m = this.metrics();
    return Number(m?.runningTrips ?? m?.tripsInProgress ?? m?.assignedTrips ?? 0);
  });

  readonly pendingPaymentsAmount = computed(() => {
    const m = this.metrics();
    return Number(m?.outstandingAmount ?? m?.outstandingTotal ?? 0);
  });

  readonly hasPendingPaymentsValue = computed(() => {
    const m = this.metrics();
    return m?.outstandingAmount != null || m?.outstandingTotal != null;
  });

  readonly isDriverView = computed(() => this.activeRole() === 'DRIVER');

  readonly maintenanceDueDashboard = computed<MaintenanceDueDashboardResponse | null>(() => {
    const data = this.metrics()?.maintenanceDueDashboard;
    return data ?? null;
  });

  trendValues = computed(() => {
    const m = this.metrics();
    const raw = m?.monthlyRevenueTrend || m?.revenueTrend || [];
    return (raw as any[]).map(v => Number(v) || 0);
  });

  trendLabels = computed(() => {
    const count = this.trendValues().length || 5;
    const labels: string[] = [];
    const now = new Date();
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      labels.push(d.toLocaleString('en', { month: 'short' }));
    }
    return labels;
  });

  chartPath = computed(() => this.buildPolyline(this.trendValues(), 500, 150));
  chartAreaPath = computed(() => {
    const line = this.buildPolyline(this.trendValues(), 500, 150);
    if (!line) return '';
    return `${line} L 450,150 L 50,150 Z`;
  });
  chartDots = computed(() => {
    const values = this.trendValues();
    if (!values.length) return [] as { x: number; y: number }[];
    const max = Math.max(...values, 1);
    const pad = 10;
    const usableH = 150 - pad * 2;
    const step = values.length === 1 ? 0 : 400 / (values.length - 1);
    return values.map((v, i) => ({
      x: 50 + i * step,
      y: pad + usableH - (v / max) * usableH
    }));
  });

  private readonly quickActionRoutes: Record<string, string> = {
    'Add Vehicle': '/vehicles',
    'New Customer': '/customers',
    'Create Booking': '/bookings',
    'Create Trip': '/trips-planning',
    'Receive Payment': '/payment-logs',
    'Expense Entry': '/expense-logs',
    'Fuel Entry': '/fuel-logs',
    'Generate Report': '/reports-bi'
  };

  /** Company admins can view the whole company or one branch; branch users always get their own branch (server rule). */
  private http = inject(HttpClient);
  readonly branches = signal<{ id: number; name: string }[]>([]);
  readonly branchId = signal<number | null>(null);
  readonly canPickBranch = computed(() => {
    const roles = (this.authService.currentUser()?.roles || JSON.parse(localStorage.getItem('roles') || '[]')) as string[];
    return roles.some(r => ['COMPANY_ADMIN', 'ADMIN', 'SUPER_ADMIN'].includes(String(r).toUpperCase()));
  });
  onBranchPick(v: string): void {
    this.branchId.set(v ? Number(v) : null);
    this.fetchMetrics();
    this.loadTodayCounters();
  }

  ngOnInit() {
    this.activeRole.set(this.resolveViewRole());
    this.fetchMetrics();
    this.loadTodayCounters();
    if (this.canPickBranch()) {
      this.http.get<any>('/api/v1/branches', { params: { size: '100' } }).subscribe({
        next: r => this.branches.set(((r?.data?.content ?? r?.data ?? []) as any[]).filter(b => (b.status || 'ACTIVE') !== 'INACTIVE')),
        error: () => this.branches.set([])
      });
    }
  }

  private resolveViewRole(): string {
    const roles = (this.authService.currentUser()?.roles
      || JSON.parse(localStorage.getItem('roles') || '[]')) as string[];
    const codes = roles.map(r => String(r).toUpperCase());
    if (codes.some(r => r.includes('DRIVER'))) return 'DRIVER';
    if (codes.some(r => r.includes('ACCOUNT'))) return 'ACCOUNTANT';
    if (codes.some(r => r.includes('VEHICLE') || r.includes('FLEET'))) return 'VEHICLE';
    if (codes.some(r => r.includes('OPERATION'))) return 'OPERATIONS';
    if (codes.some(r => r.includes('OWNER'))) return 'OWNER';
    return 'ADMIN';
  }

  fetchMetrics() {
    this.loading.set(true);
    this.loadError.set(null);
    const role = this.activeRole();
    const done = () => this.loading.set(false);
    const fail = () => {
      this.metrics.set(null);
      this.notifications.set([]);
      this.activities.set([]);
      this.loadError.set('Unable to load dashboard telemetry.');
      done();
    };
    const apply = (res: any) => {
      if (res?.success) {
        this.metrics.set(res.data);
        this.notifications.set(Array.isArray(res.data?.alerts) ? res.data.alerts : []);
        this.activities.set(Array.isArray(res.data?.recentActivities) ? res.data.recentActivities : []);
      } else {
        this.metrics.set(null);
        this.notifications.set([]);
        this.activities.set([]);
        this.loadError.set('Unable to load dashboard telemetry.');
      }
      done();
    };

    if (role === 'ADMIN') {
      this.dashboardService.getAdminMetrics(this.branchId()).subscribe({ next: apply, error: fail });
    } else if (role === 'OWNER') {
      this.dashboardService.getOwnerMetrics(this.branchId()).subscribe({ next: apply, error: fail });
    } else if (role === 'OPERATIONS') {
      this.dashboardService.getOperationsMetrics(this.branchId()).subscribe({ next: apply, error: fail });
    } else if (role === 'VEHICLE') {
      this.dashboardService.getVehicleMetrics(this.branchId()).subscribe({ next: apply, error: fail });
    } else if (role === 'ACCOUNTANT') {
      this.dashboardService.getAccountMetrics(this.branchId()).subscribe({ next: apply, error: fail });
    } else if (role === 'DRIVER') {
      this.dashboardService.getDriverMetrics(this.branchId()).subscribe({ next: apply, error: fail });
    } else {
      done();
    }
  }

  changeViewRole(role: string) {
    this.activeRole.set(role);
    this.fetchMetrics();
    this.loadTodayCounters();
  }

  goTo(path: string): void {
    this.router.navigate([path]);
  }

  private loadTodayCounters(): void {
    const bId = this.branchId();
    const baseParams: Record<string, string> = bId ? { branchId: String(bId) } : {};

    if (!this.isDriverView()) {
      this.http.get<any>('/api/v1/trips/ready-for-billing', { params: { ...baseParams, size: '1' } }).subscribe({
        next: r => {
          const d = r?.data;
          const count = Array.isArray(d) ? d.length
            : (typeof d?.totalElements === 'number' ? d.totalElements : (Array.isArray(d?.content) ? d.content.length : 0));
          this.readyToBillCount.set(count);
        },
        error: () => this.readyToBillCount.set(null)
      });
    } else {
      this.readyToBillCount.set(null);
    }

    this.loadReminders(baseParams);
  }

  private loadReminders(baseParams: Record<string, string>): void {
    const role = this.activeRole();
    if (role === 'DRIVER') {
      this.reminders.set([]);
      return;
    }
    this.remindersLoading.set(true);
    const items: ReminderAlert[] = [];
    const showFinance = ['ADMIN', 'OWNER', 'ACCOUNTANT'].includes(role);
    let pending = showFinance ? 3 : 1;
    const finish = () => {
      if (--pending <= 0) {
        items.sort((a, b) => (a.level === b.level ? 0 : a.level === 'danger' ? -1 : 1));
        this.reminders.set(items);
        this.remindersLoading.set(false);
      }
    };

    // 1. Lorry Insurance / Fitness (FC) / Permit & Driver Licence expiries (next 30 days + expired)
    this.http.get<any>('/api/v1/report-hub/run/compliance-expiry', { params: { ...baseParams, days: '30' } }).subscribe({
      next: r => {
        const rows: any[] = r?.data?.rows || [];
        const expired = rows.filter(x => Number(x.days_left) < 0 || String(x.state || '').toUpperCase() === 'EXPIRED');
        const soon = rows.filter(x => !expired.includes(x));
        if (expired.length) {
          const sample = expired.slice(0, 2).map(x => `${x.name} (${x.document})`).join(', ');
          items.push({
            id: 'doc-expired',
            level: 'danger',
            icon: 'gpp_bad',
            title: `${expired.length} document${expired.length === 1 ? '' : 's'} EXPIRED`,
            detail: sample + (expired.length > 2 ? ` +${expired.length - 2} more` : ''),
            route: '/vehicles',
            actionLabel: 'Check'
          });
        }
        if (soon.length) {
          const vehicleCount = soon.filter(x => String(x.kind || '').toLowerCase().includes('vehicle')).length;
          const driverCount = soon.filter(x => String(x.kind || '').toLowerCase().includes('driver')).length;
          const parts: string[] = [];
          if (vehicleCount) parts.push(`${vehicleCount} lorry (Ins/FC/Permit)`);
          if (driverCount) parts.push(`${driverCount} driver licence`);
          items.push({
            id: 'doc-soon',
            level: 'warning',
            icon: 'event_busy',
            title: `${soon.length} document${soon.length === 1 ? '' : 's'} expiring in 30 days`,
            detail: parts.join(' · ') || 'Insurance, FC, Permit or Licence due soon',
            route: vehicleCount ? '/vehicles' : '/drivers',
            actionLabel: 'Renew'
          });
        }
        finish();
      },
      error: finish
    });

    if (!showFinance) return;

    // 2. Customer invoices overdue (> 30 days)
    this.http.get<any>('/api/v1/report-hub/run/customer-outstanding', { params: baseParams }).subscribe({
      next: r => {
        const rows: any[] = r?.data?.rows || [];
        const overdue = rows.filter(x => (Number(x.d31_60) || 0) + (Number(x.d61_90) || 0) + (Number(x.d90) || 0) > 0.01);
        const overdueSum = overdue.reduce((s, x) => s + (Number(x.d31_60) || 0) + (Number(x.d61_90) || 0) + (Number(x.d90) || 0), 0);
        if (overdue.length) {
          items.push({
            id: 'cust-overdue',
            level: 'warning',
            icon: 'payments',
            title: `${overdue.length} customer${overdue.length === 1 ? '' : 's'} overdue (30+ days)`,
            detail: `${formatInr(overdueSum)} waiting for collection`,
            route: '/payment-logs',
            actionLabel: 'Collect'
          });
        }
        finish();
      },
      error: finish
    });

    // 3. Supplier bills overdue
    this.http.get<any>('/api/v1/report-hub/run/supplier-outstanding', { params: baseParams }).subscribe({
      next: r => {
        const rows: any[] = r?.data?.rows || [];
        const overdue = rows.filter(x => (Number(x.d1_30) || 0) + (Number(x.d31_60) || 0) + (Number(x.d61_90) || 0) + (Number(x.d90) || 0) > 0.01);
        const overdueSum = overdue.reduce((s, x) => s + (Number(x.d1_30) || 0) + (Number(x.d31_60) || 0) + (Number(x.d61_90) || 0) + (Number(x.d90) || 0), 0);
        if (overdue.length) {
          items.push({
            id: 'supp-overdue',
            level: 'danger',
            icon: 'receipt_long',
            title: `${overdue.length} supplier bill${overdue.length === 1 ? '' : 's'} overdue`,
            detail: `${formatInr(overdueSum)} due to suppliers`,
            route: '/payables',
            actionLabel: 'Pay'
          });
        }
        finish();
      },
      error: finish
    });
  }

  openMaintenanceVehicle(item: MaintenanceDueDashboardItem) {
    if (item?.vehicleId == null) return;
    this.router.navigate(['/vehicles'], { queryParams: { vehicleId: item.vehicleId } });
  }

  canCreateWorkOrder(status: string | null | undefined): boolean {
    const value = String(status || '').toUpperCase();
    return value === 'DUE' || value === 'DUE_SOON' || value === 'OVERDUE';
  }

  createWorkOrderFromAlert(item: MaintenanceDueDashboardItem, event: Event) {
    event.stopPropagation();
    if (item?.vehicleId == null || item.ruleId == null) return;
    this.router.navigate(['/work-orders/new'], {
      queryParams: { vehicleId: item.vehicleId, ruleId: item.ruleId, source: 'PREVENTIVE' }
    });
  }

  dueStatusLabel(status: string | null | undefined): string {
    switch (String(status || '').toUpperCase()) {
      case 'OVERDUE': return 'Overdue';
      case 'DUE': return 'Due';
      case 'DUE_SOON': return 'Due Soon';
      case 'UNKNOWN': return 'Unknown';
      default: return status || '—';
    }
  }

  dueStatusClass(status: string | null | undefined): string {
    switch (String(status || '').toUpperCase()) {
      case 'OVERDUE':
      case 'DUE':
        return 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300';
      case 'DUE_SOON':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300';
      case 'UNKNOWN':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300';
      default:
        return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    }
  }

  vehicleLabel(item: MaintenanceDueDashboardItem): string {
    return [item.vehicleCode, item.vehicleName].filter(Boolean).join(' — ') || `Vehicle #${item.vehicleId}`;
  }

  nextDueLabel(item: MaintenanceDueDashboardItem): string {
    if (item.nextDueKm != null) {
      return `${item.nextDueKm} km`;
    }
    if (item.nextDueDate) {
      return String(item.nextDueDate);
    }
    return '—';
  }

  executeAction(action: string) {
    const target = this.quickActionRoutes[action] || '/dashboard';
    if (target.includes('?')) {
      const [path, query] = target.split('?');
      const params: Record<string, string> = {};
      new URLSearchParams(query).forEach((v, k) => { params[k] = v; });
      this.router.navigate([path], { queryParams: params });
      return;
    }
    this.router.navigate([target]);
  }

  dueStatusColor(status: string | null | undefined): FfStatusColor {
    switch (String(status || '').toUpperCase()) {
      case 'OVERDUE':
      case 'DUE':
        return 'danger';
      case 'DUE_SOON':
        return 'warning';
      case 'UNKNOWN':
        return 'info';
      default:
        return 'neutral';
    }
  }

  private buildPolyline(values: number[], width: number, height: number): string {
    if (!values.length) return '';
    const max = Math.max(...values, 1);
    const pad = 10;
    const usableH = height - pad * 2;
    const left = 50;
    const usableW = width - 100;
    const step = values.length === 1 ? 0 : usableW / (values.length - 1);
    const points = values.map((v, i) => {
      const x = left + i * step;
      const y = pad + usableH - (v / max) * usableH;
      return `${x} ${y}`;
    });
    return `M ${points.join(' L ')}`;
  }
}
