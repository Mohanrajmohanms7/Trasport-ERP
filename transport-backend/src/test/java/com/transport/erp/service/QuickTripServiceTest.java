package com.transport.erp.service;

import com.transport.erp.dto.CustomerReceiptResponseDTO;
import com.transport.erp.dto.QuickTripDTO;
import com.transport.erp.exception.BusinessValidationException;
import com.transport.erp.model.*;
import com.transport.erp.repository.MaterialRepository;
import com.transport.erp.security.TenantAccessService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class QuickTripServiceTest {

    @Mock private BookingService bookingService;
    @Mock private TripService tripService;
    @Mock private FuelEntryService fuelEntryService;
    @Mock private ExpenseService expenseService;
    @Mock private SalesInvoiceService salesInvoiceService;
    @Mock private CustomerReceiptService customerReceiptService;
    @Mock private MaterialRepository materialRepository;
    @Mock private TenantAccessService tenantAccess;
    @Mock private RolePermissionService rolePermissionService;

    @InjectMocks private QuickTripService service;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("admin", "pw", List.of(new SimpleGrantedAuthority("ROLE_COMPANY_ADMIN"))));
        lenient().when(tenantAccess.resolveCompanyId(any())).thenReturn(1L);
        lenient().when(rolePermissionService.allowed(eq(1L), any(), any(), any())).thenReturn(true);

        Material mat = new Material();
        mat.setId(5L); mat.setCompanyId(1L); mat.setDefaultRate(BigDecimal.valueOf(1200)); mat.setIsDeleted(false);
        lenient().when(materialRepository.findById(5L)).thenReturn(Optional.of(mat));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void fullBillFlow_createsAndApprovesAllSteps_withCustomerPaidBata() {
        stubBookingAndTrip("COMPLETED");
        FuelEntry fe = new FuelEntry(); fe.setId(30L); fe.setFuelEntryNumber("FUEL-1");
        when(fuelEntryService.createFuelEntry(any(), eq("admin"))).thenReturn(fe);
        when(fuelEntryService.approveFuelEntry(30L, "admin")).thenReturn(fe);

        SalesInvoice inv = new SalesInvoice(); inv.setId(40L); inv.setInvoiceNumber("INV-1"); inv.setStatus("APPROVED"); inv.setNetAmount(BigDecimal.valueOf(4620));
        when(salesInvoiceService.createInvoiceFromTrip(20L, "admin")).thenReturn(inv);
        when(salesInvoiceService.approveInvoice(40L, "admin")).thenReturn(inv);

        CustomerReceiptResponseDTO rc = new CustomerReceiptResponseDTO(); rc.setReceiptId(50L); rc.setReceiptNumber("RCT-1"); rc.setStatus("APPROVED");
        when(customerReceiptService.createReceiptWithAllocations(any(), eq("admin"))).thenReturn(rc);
        when(customerReceiptService.approveReceipt(50L, "admin")).thenReturn(rc);

        QuickTripDTO.Request req = new QuickTripDTO.Request(
                2L, null, 5L, null, null, BigDecimal.valueOf(2), null, null,
                3L, 4L, false, LocalDate.now(), BigDecimal.valueOf(1200), "PER_TRIP", BigDecimal.valueOf(2000),
                null, null, BigDecimal.valueOf(5),
                BigDecimal.valueOf(40), BigDecimal.valueOf(3800), null, "CASH",
                BigDecimal.valueOf(300), true, null,
                BigDecimal.valueOf(4620), "UPI", "UTR123",
                "BILL", null
        );

        QuickTripDTO.Response res = service.submit(req, "admin");
        assertEquals(10L, res.bookingId());
        assertEquals(20L, res.tripId());
        assertEquals(30L, res.fuelEntryId());
        assertNull(res.expenseId()); // customer-paid bata must NOT create owner expense
        assertEquals(40L, res.invoiceId());
        assertEquals(50L, res.receiptId());
        verify(expenseService, never()).createExpense(any(), any());
        assertTrue(res.stepsCompleted().stream().anyMatch(s -> s.contains("Customer-paid bata")));
    }

    @Test
    void completeFlow_withOwnerBata_createsExpenseAndSkipsInvoice() {
        stubBookingAndTrip("COMPLETED");
        Expense ex = new Expense(); ex.setId(35L); ex.setExpenseNumber("EXP-1");
        when(expenseService.createExpense(any(), eq("admin"))).thenReturn(ex);
        when(expenseService.approveExpense(35L, "admin")).thenReturn(ex);

        QuickTripDTO.Request req = new QuickTripDTO.Request(
                2L, null, 5L, null, null, BigDecimal.valueOf(2), null, null,
                3L, 4L, false, LocalDate.now(), null, "PER_TRIP", BigDecimal.valueOf(1500),
                null, null, null,
                null, null, null, null,
                BigDecimal.valueOf(300), false, "CASH",
                null, null, null,
                "COMPLETE", "Test"
        );

        QuickTripDTO.Response res = service.submit(req, "admin");
        assertEquals(35L, res.expenseId());
        assertNull(res.invoiceId());
        assertNull(res.receiptId());
        verify(salesInvoiceService, never()).createInvoiceFromTrip(any(), any());
    }

    @Test
    void saveMode_dispatchesWithoutCompleting() {
        stubBookingAndTrip("DISPATCHED");
        QuickTripDTO.Request req = new QuickTripDTO.Request(
                2L, null, 5L, null, null, BigDecimal.ONE, null, null,
                3L, 4L, false, LocalDate.now(), BigDecimal.valueOf(1000), "PER_TRIP", BigDecimal.ZERO,
                null, null, BigDecimal.valueOf(5),
                null, null, null, null,
                null, true, null,
                null, null, null,
                "SAVE", null
        );
        QuickTripDTO.Response res = service.submit(req, "admin");
        assertEquals("DISPATCHED", res.tripStatus());
        verify(tripService, never()).completeTrip(any(), any());
    }

    @Test
    void futureDate_orMissingCustomer_rejected() {
        QuickTripDTO.Request noCust = new QuickTripDTO.Request(
                null, null, 5L, null, null, BigDecimal.ONE, null, null,
                3L, 4L, false, LocalDate.now(), null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, "SAVE", null
        );
        assertThrows(BusinessValidationException.class, () -> service.submit(noCust, "admin"));

        QuickTripDTO.Request future = new QuickTripDTO.Request(
                2L, null, 5L, null, null, BigDecimal.ONE, null, null,
                3L, 4L, false, LocalDate.now().plusDays(1), null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, "SAVE", null
        );
        assertThrows(BusinessValidationException.class, () -> service.submit(future, "admin"));
    }

    @Test
    void deniedInvoicePermission_blocksBillMode() {
        when(rolePermissionService.allowed(eq(1L), any(), argThat(m -> "invoices".equals(m.key())), eq(RolePermissionService.Action.ADD)))
                .thenReturn(false);
        QuickTripDTO.Request req = new QuickTripDTO.Request(
                2L, null, 5L, null, null, BigDecimal.ONE, null, null,
                3L, 4L, false, LocalDate.now(), null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, "BILL", null
        );
        assertThrows(AccessDeniedException.class, () -> service.submit(req, "admin"));
        verify(bookingService, never()).createBooking(any(), any());
    }

    private void stubBookingAndTrip(String endStatus) {
        Booking b = new Booking(); b.setId(10L); b.setBookingNumber("BKG-1");
        when(bookingService.createBooking(any(), eq("admin"))).thenReturn(b);
        when(bookingService.approveBooking(10L, "admin")).thenReturn(b);

        Vehicle v = new Vehicle(); v.setId(3L);
        Driver d = new Driver(); d.setId(4L);
        Trip t = new Trip(); t.setId(20L); t.setTripNumber("TRIP-1"); t.setVehicle(v); t.setDriver(d); t.setStatus("PLANNED");
        Trip dispatched = new Trip(); dispatched.setId(20L); dispatched.setTripNumber("TRIP-1"); dispatched.setVehicle(v); dispatched.setDriver(d); dispatched.setStatus("DISPATCHED");
        Trip completed = new Trip(); completed.setId(20L); completed.setTripNumber("TRIP-1"); completed.setVehicle(v); completed.setDriver(d); completed.setStatus("COMPLETED");

        when(tripService.createTrip(any(), eq("admin"))).thenReturn(t);
        when(tripService.dispatchTrip(20L, "admin")).thenReturn(dispatched);
        if ("COMPLETED".equals(endStatus)) {
            when(tripService.completeTrip(20L, "admin")).thenReturn(completed);
        }
    }
}
