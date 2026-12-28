package com.transport.erp.service;

import com.transport.erp.dto.CustomerReceiptDTO;
import com.transport.erp.dto.CustomerReceiptResponseDTO;
import com.transport.erp.dto.QuickTripDTO;
import com.transport.erp.exception.BusinessValidationException;
import com.transport.erp.model.*;
import com.transport.erp.repository.MaterialRepository;
import com.transport.erp.security.TenantAccessService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Single-entry daily workflow orchestrator. Reuses every existing ERP service (Booking, Trip, Fuel, Expense,
 * SalesInvoice, CustomerReceipt) inside one transaction — zero parallel business logic, full V92 permission checks.
 */
@Service
public class QuickTripService {

    @Autowired private BookingService bookingService;
    @Autowired private TripService tripService;
    @Autowired private FuelEntryService fuelEntryService;
    @Autowired private ExpenseService expenseService;
    @Autowired private SalesInvoiceService salesInvoiceService;
    @Autowired private CustomerReceiptService customerReceiptService;
    @Autowired private MaterialRepository materialRepository;
    @Autowired private TenantAccessService tenantAccess;
    @Autowired private RolePermissionService rolePermissionService;

    @Transactional
    public QuickTripDTO.Response submit(QuickTripDTO.Request req, String username) {
        if (req == null) throw invalid("Empty Request", "QUICK_TRIP_EMPTY", "Fill in the trip details first.");
        if (req.customerId() == null) throw invalid("Customer Required", "QUICK_TRIP_CUSTOMER", "Select a customer.");
        if (req.materialId() == null) throw invalid("Material Required", "QUICK_TRIP_MATERIAL", "Select a material.");
        if (req.vehicleId() == null) throw invalid("Lorry Required", "QUICK_TRIP_VEHICLE", "Select a lorry.");
        if (req.quantity() == null || req.quantity().signum() <= 0) {
            throw invalid("Invalid Quantity", "QUICK_TRIP_QTY", "Enter a quantity greater than 0.");
        }

        LocalDate tripDate = req.tripDate() != null ? req.tripDate() : LocalDate.now();
        if (tripDate.isAfter(LocalDate.now())) {
            throw invalid("Future Date Not Allowed", "QUICK_TRIP_DATE_FUTURE", "Trip date cannot be in the future.");
        }

        String mode = req.mode() == null || req.mode().isBlank() ? "COMPLETE" : req.mode().trim().toUpperCase(Locale.ROOT);
        boolean doComplete = "COMPLETE".equals(mode) || "BILL".equals(mode);
        boolean doBill = "BILL".equals(mode);
        boolean doFuel = (req.dieselLitres() != null && req.dieselLitres().signum() > 0)
                || (req.dieselAmount() != null && req.dieselAmount().signum() > 0);
        boolean customerPaidBata = Boolean.TRUE.equals(req.bataPaidByCustomer())
                && req.bataAmount() != null && req.bataAmount().signum() > 0;
        boolean ownerBata = !Boolean.TRUE.equals(req.bataPaidByCustomer())
                && req.bataAmount() != null && req.bataAmount().signum() > 0;
        boolean doPayment = req.paymentAmount() != null && req.paymentAmount().signum() > 0;

        Long companyId = tenantAccess.resolveCompanyId(null);
        List<String> roles = currentRoles();

        // Enforce V92 role permissions up front so nothing partially runs before failing.
        requirePerm(companyId, roles, "bookings", RolePermissionService.Action.ADD, "create Bookings");
        requirePerm(companyId, roles, "bookings", RolePermissionService.Action.APPROVE, "approve Bookings");
        requirePerm(companyId, roles, "trips", RolePermissionService.Action.ADD, "create Trips");
        if (doComplete) requirePerm(companyId, roles, "trips", RolePermissionService.Action.EDIT, "complete Trips");
        if (doFuel) requirePerm(companyId, roles, "fuel", RolePermissionService.Action.ADD, "add Fuel entries");
        if (ownerBata) requirePerm(companyId, roles, "expenses", RolePermissionService.Action.ADD, "add Expenses");
        if (doBill) requirePerm(companyId, roles, "invoices", RolePermissionService.Action.ADD, "create Invoices");
        if (doPayment) requirePerm(companyId, roles, "receipts", RolePermissionService.Action.ADD, "record Payments");

        // Resolve material safely for default rate / GST / UOM hints.
        Material material = materialRepository.findById(req.materialId())
                .filter(m -> !Boolean.TRUE.equals(m.getIsDeleted()))
                .orElseThrow(() -> invalid("Material Not Found", "QUICK_TRIP_MATERIAL_MISSING", "Selected material was not found."));
        tenantAccess.assertOwned(material.getCompanyId());

        BigDecimal rate = req.rate() != null && req.rate().signum() >= 0
                ? req.rate()
                : (material.getDefaultRate() != null ? material.getDefaultRate() : BigDecimal.ZERO);
        BigDecimal gst = req.gstPercentage() != null && req.gstPercentage().signum() >= 0
                ? req.gstPercentage()
                : BigDecimal.valueOf(5);
        BigDecimal transportAmt = req.transportAmount() != null && req.transportAmount().signum() >= 0
                ? req.transportAmount() : BigDecimal.ZERO;
        BigDecimal loading = req.loadingCharge() != null && req.loadingCharge().signum() >= 0
                ? req.loadingCharge() : BigDecimal.ZERO;
        BigDecimal royalty = req.royaltyRate() != null && req.royaltyRate().signum() >= 0
                ? req.royaltyRate() : BigDecimal.ZERO;
        String transportBasis = "PER_UNIT".equalsIgnoreCase(req.transportBasis()) ? "PER_UNIT" : "PER_TRIP";

        List<String> steps = new ArrayList<>();

        // 1. Booking (create + approve)
        Booking booking = new Booking();
        Customer custRef = new Customer(); custRef.setId(req.customerId());
        booking.setCustomer(custRef);
        if (req.deliverySiteId() != null) {
            CustomerDeliverySite siteRef = new CustomerDeliverySite(); siteRef.setId(req.deliverySiteId());
            booking.setDeliverySite(siteRef);
        }
        booking.setBookingDate(tripDate);
        booking.setRemarks(req.remarks() != null && !req.remarks().isBlank() ? req.remarks().trim() : "Created via Quick Trip");
        BookingDetail bd = new BookingDetail();
        Material matRef = new Material(); matRef.setId(material.getId());
        bd.setMaterial(matRef);
        if (req.uomId() != null) { UomMaster u = new UomMaster(); u.setId(req.uomId()); bd.setUom(u); }
        bd.setQuantity(req.quantity());
        bd.setRate(rate);
        bd.setTransportBasis(transportBasis);
        bd.setTransportRate(transportAmt);
        bd.setLoadingCharge(loading);
        bd.setRoyaltyRate(royalty);
        bd.setGstPercentage(gst);
        booking.setDetails(new ArrayList<>(List.of(bd)));

        Booking savedBooking = bookingService.createBooking(booking, username);
        savedBooking = bookingService.approveBooking(savedBooking.getId(), username);
        steps.add("Booking " + savedBooking.getBookingNumber() + " approved");

        // 2. Trip (create + dispatch + optional complete)
        Trip trip = new Trip();
        Booking bRef = new Booking(); bRef.setId(savedBooking.getId());
        trip.setBooking(bRef);
        Vehicle vRef = new Vehicle(); vRef.setId(req.vehicleId());
        trip.setVehicle(vRef);
        if (req.driverId() != null) {
            Driver dRef = new Driver(); dRef.setId(req.driverId());
            trip.setDriver(dRef);
        }
        if (req.quarryId() != null) {
            Quarry qRef = new Quarry(); qRef.setId(req.quarryId());
            trip.setQuarry(qRef);
        }
        trip.setTripDate(tripDate);
        trip.setConfirmDriverOverride(Boolean.TRUE.equals(req.confirmDriverOverride()));
        trip.setCustomerPaidBata(customerPaidBata ? req.bataAmount() : null);
        trip.setRemarks(req.remarks());

        TripDetail td = new TripDetail();
        Material tMatRef = new Material(); tMatRef.setId(material.getId());
        td.setMaterial(tMatRef);
        td.setQuantity(req.quantity());
        td.setLoadedQuantity(req.loadedQuantity() != null && req.loadedQuantity().signum() > 0 ? req.loadedQuantity() : req.quantity());
        td.setDeliveredQuantity(req.deliveredQuantity() != null && req.deliveredQuantity().signum() > 0 ? req.deliveredQuantity() : req.quantity());
        td.setRate(rate);
        td.setLoadingCharges(loading);
        td.setRoyalty(royalty);
        if ("PER_TRIP".equals(transportBasis)) td.setTransportAmount(transportAmt);
        trip.setDetails(new ArrayList<>(List.of(td)));

        Trip savedTrip = tripService.createTrip(trip, username);
        if (savedTrip.getVehicle() != null && savedTrip.getDriver() != null) {
            savedTrip = tripService.dispatchTrip(savedTrip.getId(), username);
            if (doComplete) {
                savedTrip = tripService.completeTrip(savedTrip.getId(), username);
                steps.add("Trip " + savedTrip.getTripNumber() + " completed");
            } else {
                steps.add("Trip " + savedTrip.getTripNumber() + " dispatched");
            }
        } else {
            if (doComplete) {
                throw invalid("Driver Required", "QUICK_TRIP_DRIVER", "Select a driver to complete the trip.");
            }
            steps.add("Trip " + savedTrip.getTripNumber() + " planned");
        }

        // 3. Optional Fuel Entry
        Long fuelId = null; String fuelNo = null;
        if (doFuel) {
            if (savedTrip.getDriver() == null) {
                throw invalid("Driver Required For Fuel", "QUICK_TRIP_FUEL_DRIVER", "Select a driver to record diesel for this trip.");
            }
            BigDecimal litres = req.dieselLitres() != null && req.dieselLitres().signum() > 0 ? req.dieselLitres() : BigDecimal.ONE;
            BigDecimal total = req.dieselAmount() != null && req.dieselAmount().signum() > 0 ? req.dieselAmount() : BigDecimal.ZERO;
            BigDecimal ratePerLitre = total.signum() > 0 ? total.divide(litres, 2, RoundingMode.HALF_UP) : BigDecimal.ZERO;
            FuelEntry fe = new FuelEntry();
            fe.setFuelDate(tripDate);
            Vehicle fv = new Vehicle(); fv.setId(savedTrip.getVehicle().getId()); fe.setVehicle(fv);
            Driver fd = new Driver(); fd.setId(savedTrip.getDriver().getId()); fe.setDriver(fd);
            Trip ft = new Trip(); ft.setId(savedTrip.getId()); fe.setTrip(ft);
            fe.setFuelQuantity(litres);
            fe.setRatePerLitre(ratePerLitre);
            fe.setTotalAmount(total);
            fe.setFuelStation(req.fuelStation());
            fe.setPaymentMethod(req.fuelPaymentMethod() != null && !req.fuelPaymentMethod().isBlank() ? req.fuelPaymentMethod() : "CASH");
            fe.setRemarks("Quick Trip " + savedTrip.getTripNumber());
            fe.setPreviousOdometer(null);
            fe.setCurrentOdometer(null);
            FuelEntry savedFuel = fuelEntryService.createFuelEntry(fe, username);
            if (canPerm(companyId, roles, "fuel", RolePermissionService.Action.APPROVE)) {
                savedFuel = fuelEntryService.approveFuelEntry(savedFuel.getId(), username);
                steps.add("Fuel " + savedFuel.getFuelEntryNumber() + " approved");
            } else {
                steps.add("Fuel " + savedFuel.getFuelEntryNumber() + " saved (pending approval)");
            }
            fuelId = savedFuel.getId(); fuelNo = savedFuel.getFuelEntryNumber();
        }

        // 4. Optional Owner Driver Bata Expense (customer-paid bata is already saved on the trip itself)
        Long expId = null; String expNo = null;
        if (ownerBata) {
            Expense ex = new Expense();
            ex.setExpenseDate(tripDate);
            ex.setCategory("DRIVER_BATA");
            Vehicle ev = new Vehicle(); ev.setId(savedTrip.getVehicle().getId()); ex.setVehicle(ev);
            if (savedTrip.getDriver() != null) {
                Driver ed = new Driver(); ed.setId(savedTrip.getDriver().getId()); ex.setDriver(ed);
            }
            Trip et = new Trip(); et.setId(savedTrip.getId()); ex.setTrip(et);
            ex.setDescription("Driver bata — Quick Trip " + savedTrip.getTripNumber());
            ex.setAmount(req.bataAmount());
            ex.setGstAmount(BigDecimal.ZERO);
            ex.setPaymentMethod(req.bataPaymentMethod() != null && !req.bataPaymentMethod().isBlank() ? req.bataPaymentMethod() : "CASH");
            Expense savedExp = expenseService.createExpense(ex, username);
            if (canPerm(companyId, roles, "expenses", RolePermissionService.Action.APPROVE)) {
                savedExp = expenseService.approveExpense(savedExp.getId(), username);
                steps.add("Bata expense " + savedExp.getExpenseNumber() + " approved");
            } else {
                steps.add("Bata expense " + savedExp.getExpenseNumber() + " saved (pending approval)");
            }
            expId = savedExp.getId(); expNo = savedExp.getExpenseNumber();
        } else if (customerPaidBata) {
            steps.add("Customer-paid bata ₹" + req.bataAmount().toPlainString() + " noted on trip");
        }

        // 5. Optional Sales Invoice (from trip + approve when permitted)
        Long invId = null; String invNo = null; String invStatus = null; BigDecimal invNet = null;
        if (doBill) {
            SalesInvoice inv = salesInvoiceService.createInvoiceFromTrip(savedTrip.getId(), username);
            if (canPerm(companyId, roles, "invoices", RolePermissionService.Action.APPROVE)) {
                inv = salesInvoiceService.approveInvoice(inv.getId(), username);
                steps.add("Invoice " + inv.getInvoiceNumber() + " approved");
            } else {
                steps.add("Invoice " + inv.getInvoiceNumber() + " saved as draft");
            }
            invId = inv.getId(); invNo = inv.getInvoiceNumber(); invStatus = inv.getStatus(); invNet = inv.getNetAmount();
        }

        // 6. Optional Customer Receipt (allocates to new invoice when approved, else advance)
        Long rcId = null; String rcNo = null; String rcStatus = null;
        if (doPayment) {
            CustomerReceiptDTO rdto = new CustomerReceiptDTO();
            rdto.setCustomerId(req.customerId());
            rdto.setBookingId(savedBooking.getId());
            rdto.setReceiptDate(tripDate);
            rdto.setAmountReceived(req.paymentAmount());
            rdto.setPaymentMethod(req.paymentMethod() != null && !req.paymentMethod().isBlank() ? req.paymentMethod() : "UPI");
            rdto.setReferenceNumber(req.paymentReference());
            rdto.setRemarks("Quick Trip " + savedTrip.getTripNumber());
            if (invId != null && "APPROVED".equalsIgnoreCase(invStatus)) {
                CustomerReceiptDTO.AllocationDTO alloc = new CustomerReceiptDTO.AllocationDTO();
                alloc.setInvoiceId(invId);
                alloc.setAmount(invNet != null && req.paymentAmount().compareTo(invNet) > 0 ? invNet : req.paymentAmount());
                rdto.setAllocations(List.of(alloc));
            }
            CustomerReceiptResponseDTO savedRc = customerReceiptService.createReceiptWithAllocations(rdto, username);
            if (canPerm(companyId, roles, "receipts", RolePermissionService.Action.APPROVE)) {
                savedRc = customerReceiptService.approveReceipt(savedRc.getReceiptId(), username);
                steps.add("Receipt " + savedRc.getReceiptNumber() + " approved");
            } else {
                steps.add("Receipt " + savedRc.getReceiptNumber() + " saved (pending approval)");
            }
            rcId = savedRc.getReceiptId(); rcNo = savedRc.getReceiptNumber(); rcStatus = savedRc.getStatus();
        }

        return new QuickTripDTO.Response(
                savedBooking.getId(), savedBooking.getBookingNumber(),
                savedTrip.getId(), savedTrip.getTripNumber(), savedTrip.getStatus(),
                fuelId, fuelNo, expId, expNo,
                invId, invNo, invStatus, invNet,
                rcId, rcNo, rcStatus, steps
        );
    }

    private List<String> currentRoles() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) return List.of();
        return auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .filter(a -> a != null && a.startsWith("ROLE_"))
                .map(a -> a.substring(5))
                .toList();
    }

    private boolean canPerm(Long companyId, List<String> roles, String moduleKey, RolePermissionService.Action action) {
        if (roles.contains("SUPER_ADMIN") || companyId == null) return true;
        return RolePermissionService.MODULES.stream()
                .filter(m -> m.key().equals(moduleKey))
                .findFirst()
                .map(m -> rolePermissionService.allowed(companyId, roles, m, action))
                .orElse(true);
    }

    private void requirePerm(Long companyId, List<String> roles, String moduleKey, RolePermissionService.Action action, String desc) {
        if (!canPerm(companyId, roles, moduleKey, action)) {
            throw new AccessDeniedException("Your role cannot " + desc + ".");
        }
    }

    private static BusinessValidationException invalid(String title, String code, String message) {
        return new BusinessValidationException(title, code, message, "Check the Quick Trip form and try again.");
    }
}
