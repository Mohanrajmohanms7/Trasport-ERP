package com.transport.erp.service;

import com.transport.erp.security.TenantAccessService;

import com.transport.erp.model.Trip;
import com.transport.erp.model.TripDetail;
import com.transport.erp.model.AppSetting;
import com.transport.erp.model.SalesInvoice;
import com.transport.erp.model.AppUser;

import com.transport.erp.model.Booking;
import com.transport.erp.model.BookingDetail;
import com.transport.erp.model.Quarry;
import com.transport.erp.model.LoadingLocation;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.HashMap;
import java.util.Map;
import com.transport.erp.repository.BookingRepository;
import com.transport.erp.repository.TripRepository;
import com.transport.erp.repository.SalesInvoiceRepository;
import com.transport.erp.exception.BusinessValidationException;
import com.transport.erp.model.VehicleDriverAssignment;
import com.transport.erp.repository.VehicleDriverAssignmentRepository;
import com.transport.erp.repository.VehicleRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;


@Service
public class TripService {

    /** Client billing basis (Platform Admin). May be absent in plain unit tests. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private BillingQuantityPolicy billingQuantityPolicy;

    /** Business-rule checks (flow review). May be absent in plain unit tests. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private OperationalGuards operationalGuards;


    @Autowired
    private TripRepository tripRepository;

    @Autowired
    private SalesInvoiceRepository salesInvoiceRepository;

    @Autowired
    private BookingRepository bookingRepository;

    @Autowired
    private VehicleDriverAssignmentRepository assignmentRepository;

    @Autowired
    private VehicleRepository vehicleRepository;

    @Autowired
    private VehicleMaintenanceStateService maintenanceState;

    @Autowired
    private TenantAccessService tenantAccess;

    @Autowired
    private BusinessDependencyValidationService validationService;

    @Autowired
    private AuditService auditService;




    @Autowired
    private AppSettingService settingService;

    @Autowired
    private DocumentNumberService documentNumberService;

    @Autowired
    private com.transport.erp.repository.QuarryRepository quarryRepository;

    @Autowired
    private com.transport.erp.repository.LoadingLocationRepository loadingLocationRepository;




    public Page<Trip> getTrips(Long companyId, String status, Pageable pageable) {
        Page<Trip> trips = tripRepository.findForList(companyId, tenantAccess.listBranchScope(), (status == null || status.trim().isEmpty() ? null : status.trim()), pageable);
        trips.forEach(this::populateBillingStatus);
        return trips;
    }

    /** Trip dropdowns (see TripRepository.searchForPicker). */
    public Page<Trip> searchForPicker(Long companyId, String search, boolean billable, Pageable pageable) {
        Page<Trip> trips = tripRepository.searchForPicker(companyId, search == null ? "" : search.trim(), billable, pageable);
        trips.forEach(this::populateBillingStatus);
        return trips;
    }

    public Trip getTripById(Long id) {
        Trip trip = tripRepository.findById(id)
                .filter(t -> !Boolean.TRUE.equals(t.getIsDeleted()))
                .orElseThrow(() -> new IllegalArgumentException("Trip not found: " + id));
        tenantAccess.assertOwned(trip.getCompanyId());
        tenantAccess.assertBranchVisible(trip.getBranchId());
        populateBillingStatus(trip);
        return trip;
    }

    public Page<Trip> getTripsReadyForBilling(Long companyId, Pageable pageable) {
        AppUser currentUser = tenantAccess.requireCurrentUser();
        // Company admins work across every branch of their company (as on every other screen); only branch-level
        // users are limited to their own branch. Before, company admins never saw other branches' trips to bill.
        Long targetBranchId = null;
        if (!tenantAccess.isSuperAdmin(currentUser) && !tenantAccess.isCompanyWideAdmin(currentUser)) {
            targetBranchId = currentUser.getBranchId();
        }
        Page<Trip> trips = tripRepository.findCompletedTripsReadyForBilling(companyId, targetBranchId, pageable);
        trips.forEach(this::populateBillingStatus);
        return trips;
    }


    public void populateBillingStatus(Trip trip) {
        if (trip == null) return;
        List<SalesInvoice> invoices = salesInvoiceRepository.findInvoicesByTripId(trip.getId());
        if (invoices != null && !invoices.isEmpty()) {
            SalesInvoice inv = invoices.get(0);
            if ("DRAFT".equals(inv.getStatus())) {
                trip.setBillingStatus("INVOICE_DRAFT");
            } else {
                trip.setBillingStatus("INVOICED");
            }
            trip.setAssociatedInvoiceNumber(inv.getInvoiceNumber());
            trip.setAssociatedInvoiceId(inv.getId());
        } else {
            if ("COMPLETED".equals(trip.getStatus())) {
                trip.setBillingStatus("READY_FOR_BILLING");
            } else {
                trip.setBillingStatus("NOT_READY");
            }
        }
    }


    @Transactional
    public Trip createTrip(Trip trip, String createdByUsername) {
        String prefix = settingService.getByKey("PREFIX_TRIP").map(s -> s.getValueData()).orElse("TRIP-");
        String defaultStatus = settingService.getByKey("DEFAULT_TRIP_STATUS").map(s -> s.getValueData()).orElse("PLANNED");

        if (trip.getBooking() == null || trip.getBooking().getId() == null) {
            throw new IllegalArgumentException("A trip must be planned against a booking.");
        }
        // Lock the booking so two trips cannot both use its remaining quantity at the same time.
        Booking booking = bookingRepository.findAndLockById(trip.getBooking().getId())
                .orElseThrow(() -> new IllegalArgumentException("Booking not found: " + trip.getBooking().getId()));
        tenantAccess.assertOwned(booking.getCompanyId());
        tenantAccess.assertBranchAccess(booking.getBranchId());
        if (!"APPROVED".equalsIgnoreCase(booking.getStatus())) {
            throw new BusinessValidationException(
                    "Booking Not Approved",
                    "TRIP_BOOKING_NOT_APPROVED",
                    "Booking " + booking.getBookingNumber() + " is " + booking.getStatus() + ". Trips can only be planned for approved bookings.",
                    "Approve the booking first, then plan the trip.");
        }
        trip.setBooking(booking);
        trip.setCompanyId(booking.getCompanyId());
        trip.setBranchId(booking.getBranchId());

        trip.setTripDate(resolveTripDate(trip.getTripDate(), booking));
        trip.setTripNumber(documentNumberService.next(trip.getCompanyId(), DocumentNumberService.TRIP, prefix, trip.getTripDate()));
        trip.setStatus(defaultStatus);
        trip.setIsDeleted(false);
        trip.setCreatedBy(createdByUsername);
        trip.setUpdatedBy(createdByUsername);
        if (trip.getCode() == null) trip.setCode(trip.getTripNumber());
        if (trip.getName() == null) trip.setName("Trip " + trip.getTripNumber());

        resolveLoadingSource(trip, trip.getQuarry(), trip.getLoadingLocation());
        validateVehicleDriverAssignment(trip, null, null, trip.getConfirmDriverOverride());
        if (operationalGuards != null) {   // new trips: no inactive vehicle / driver
            operationalGuards.assertActive("vehicles", (trip.getVehicle() != null ? trip.getVehicle().getId() : null), "Vehicle");
            operationalGuards.assertActive("drivers", (trip.getDriver() != null ? trip.getDriver().getId() : null), "Driver");
        }
        assertVehicleAvailableForNewTrip(trip, null);

        if (trip.getDetails() != null) {
            for (TripDetail detail : trip.getDetails()) {
                detail.setTrip(trip);
                detail.setIsDeleted(false);
                detail.setCreatedBy(createdByUsername);
                detail.setUpdatedBy(createdByUsername);
                detail.setCompanyId(trip.getCompanyId());
                detail.setBranchId(trip.getBranchId());
            }
        }
        applyBookingLines(trip, booking, null);
        trip.setCustomerPaidBata(checkBata(trip.getCustomerPaidBata()));

        Trip saved = tripRepository.save(trip);

        auditService.log(createdByUsername, "TRIP_PLANNED", "trips", saved.getId(), null,
                "Planned dispatch trip number: " + saved.getTripNumber());

        return saved;
    }

    @Transactional
    public Trip updateTrip(Long id, Trip details, String updatedByUsername) {
        Trip existing = tripRepository.findAndLockById(id)
                .orElseThrow(() -> new IllegalArgumentException("Trip not found: " + id));
        tenantAccess.assertOwned(existing.getCompanyId());
        if (existing.getBranchId() != null) {
            tenantAccess.assertBranchAccess(existing.getBranchId());
        }

        String status = existing.getStatus() != null ? existing.getStatus().toUpperCase() : "PLANNED";
        if ("CANCELLED".equals(status)) {
            throw new BusinessValidationException("Trip Cancelled", "TRIP_UPDATE_CANCELLED",
                    "Trip " + existing.getTripNumber() + " is cancelled and cannot be edited.",
                    "Plan a new trip instead.");
        }
        if (salesInvoiceRepository.countByTripIdAndIsDeletedFalse(existing.getId()) > 0) {
            throw new BusinessValidationException("Trip Already Invoiced", "TRIP_UPDATE_INVOICED",
                    "Trip " + existing.getTripNumber() + " is on an invoice, so its quantities and rates are locked.",
                    "Cancel the invoice first if the trip really needs correcting.");
        }
        boolean completed = "COMPLETED".equals(status);

        Booking booking = bookingRepository.findAndLockById(existing.getBooking().getId())
                .orElseThrow(() -> new IllegalArgumentException("Booking not found for trip " + existing.getTripNumber()));

        Long previousVehicleId = existing.getVehicle() == null ? null : existing.getVehicle().getId();
        Long previousDriverId = existing.getDriver() == null ? null : existing.getDriver().getId();
        if (completed && operationalGuards != null) {
            // Payroll counts completed trips by date: keep approved / paid months stable even when the date itself is unchanged.
            operationalGuards.assertPayrollMonthOpen(previousDriverId, existing.getTripDate(),
                    details.getTripDate() != null ? details.getTripDate() : existing.getTripDate());
        }
        if (!completed) {
            // Vehicle/driver cannot change after the truck has delivered.
            existing.setVehicle(details.getVehicle());
            existing.setDriver(details.getDriver());
            if (operationalGuards != null) {   // a newly chosen vehicle / driver must be active (unchanged ones may stay)
                Long nv = (details.getVehicle() != null ? details.getVehicle().getId() : null), nd = (details.getDriver() != null ? details.getDriver().getId() : null);
                if (nv != null && !nv.equals(previousVehicleId)) operationalGuards.assertActive("vehicles", nv, "Vehicle");
                if (nd != null && !nd.equals(previousDriverId)) operationalGuards.assertActive("drivers", nd, "Driver");
            }
            validateVehicleDriverAssignment(existing, previousVehicleId, previousDriverId, details.getConfirmDriverOverride());
            assertVehicleAvailableForNewTrip(existing, previousVehicleId);
        }
        if (details.getTripDate() != null) {
            existing.setTripDate(resolveTripDate(details.getTripDate(), booking));
        }
        resolveLoadingSource(existing, details.getQuarry(), details.getLoadingLocation());
        existing.setRemarks(details.getRemarks());
        setCustomerPaidBata(existing, details.getCustomerPaidBata());
        existing.setUpdatedBy(updatedByUsername);

        // Replace details
        existing.getDetails().clear();
        if (details.getDetails() != null) {
            for (TripDetail d : details.getDetails()) {
                d.setId(null);          // lines are replaced; ids sent by API clients must not be re-attached
                d.setVersion(null);
                d.setTrip(existing);
                d.setIsDeleted(false);
                d.setCreatedBy(updatedByUsername);
                d.setUpdatedBy(updatedByUsername);
                d.setCompanyId(existing.getCompanyId());
                d.setBranchId(existing.getBranchId());
                existing.getDetails().add(d);
            }
        }
        applyBookingLines(existing, booking, existing.getId());

        Trip saved = tripRepository.save(existing);
        refreshBookingCompletion(booking.getId(), updatedByUsername);

        auditService.log(updatedByUsername, "TRIP_UPDATED", "trips", saved.getId(), null,
                "Updated allocations for trip: " + saved.getTripNumber());

        return saved;
    }

    /**
     * A booking becomes COMPLETED automatically once completed trips have delivered every booked material
     * in full; if a later weighbridge correction drops below that, an auto-completed booking goes back to APPROVED.
     */
    public void refreshBookingCompletion(Long bookingId, String username) {
        if (bookingId == null) return;
        Booking booking = bookingRepository.findById(bookingId).orElse(null);
        if (booking == null) return;
        String st = booking.getStatus() == null ? "" : booking.getStatus().toUpperCase();
        if (!"APPROVED".equals(st) && !"COMPLETED".equals(st)) return;

        Map<Long, BigDecimal> booked = new HashMap<>();
        for (BookingDetail bd : booking.getDetails()) {
            if (bd.getMaterial() == null || Boolean.TRUE.equals(bd.getIsDeleted())) continue;
            booked.merge(bd.getMaterial().getId(), nz(bd.getQuantity()), BigDecimal::add);
        }
        if (booked.isEmpty()) return;
        Map<Long, BigDecimal> delivered = new HashMap<>();
        for (Object[] row : tripRepository.sumDeliveredByMaterialForBooking(bookingId)) {
            delivered.put(((Number) row[0]).longValue(), new BigDecimal(row[1].toString()));
        }
        boolean full = booked.entrySet().stream()
                .allMatch(e -> delivered.getOrDefault(e.getKey(), BigDecimal.ZERO).compareTo(e.getValue()) >= 0);
        boolean openTrips = tripRepository.countOpenTripsForBooking(bookingId) > 0;

        String next = st;
        if ("APPROVED".equals(st) && full && !openTrips) next = "COMPLETED";
        else if ("COMPLETED".equals(st) && !full && booking.getRemarks() != null && booking.getRemarks().contains("[auto-completed]")) next = "APPROVED";
        if (next.equals(st)) return;

        booking.setStatus(next);
        if ("COMPLETED".equals(next)) {
            booking.setRemarks((booking.getRemarks() == null ? "" : booking.getRemarks() + " ") + "[auto-completed]");
        } else {
            booking.setRemarks(booking.getRemarks().replace("[auto-completed]", "").trim());
        }
        booking.setUpdatedBy(username);
        bookingRepository.save(booking);
        auditService.log(username, "BOOKING_" + next, "bookings", booking.getId(), null,
                "Booking " + booking.getBookingNumber() + " is now " + next + " (delivery " + (full ? "complete" : "incomplete") + ")");
    }

    /** Defaults to today; no future dates and not before the booking date. */
    private LocalDate resolveTripDate(LocalDate requested, Booking booking) {
        LocalDate date = requested != null ? requested : LocalDate.now();
        if (date.isAfter(LocalDate.now())) {
            throw new BusinessValidationException("Trip Date In Future", "TRIP_DATE_IN_FUTURE",
                    "Trip date " + date + " is in the future.", "Use today's date or an earlier date.");
        }
        if (booking != null && booking.getBookingDate() != null && date.isBefore(booking.getBookingDate())) {
            throw new BusinessValidationException("Trip Before Booking", "TRIP_DATE_BEFORE_BOOKING",
                    "Trip date " + date + " is before booking date " + booking.getBookingDate() + ".",
                    "Use a trip date on or after the booking date.");
        }
        return date;
    }

    /** Quarry and loading point are optional but must belong to the same company. */
    private void resolveLoadingSource(Trip trip, Quarry quarryRef, LoadingLocation locationRef) {
        Quarry quarry = null;
        if (quarryRef != null && quarryRef.getId() != null) {
            quarry = quarryRepository.findById(quarryRef.getId())
                    .filter(q -> !Boolean.TRUE.equals(q.getIsDeleted()))
                    .orElseThrow(() -> new IllegalArgumentException("Quarry not found: " + quarryRef.getId()));
            tenantAccess.assertOwned(quarry.getCompanyId());
        }
        LoadingLocation location = null;
        if (locationRef != null && locationRef.getId() != null) {
            location = loadingLocationRepository.findById(locationRef.getId())
                    .filter(l -> !Boolean.TRUE.equals(l.getIsDeleted()))
                    .orElseThrow(() -> new IllegalArgumentException("Loading location not found: " + locationRef.getId()));
            tenantAccess.assertOwned(location.getCompanyId());
        }
        trip.setQuarry(quarry);
        trip.setLoadingLocation(location);
    }

    /**
     * Each trip line must be a material on the booking. Missing rates are copied from the booking,
     * weighbridge values are checked, and the total moved per material may not exceed the booked
     * quantity plus the BOOKING_QTY_TOLERANCE_PERCENT setting (default 0).
     */
    private void applyBookingLines(Trip trip, Booking booking, Long excludeTripId) {
        if (trip.getDetails() == null || trip.getDetails().isEmpty()) {
            throw new IllegalArgumentException("Add at least one material line to the trip.");
        }

        Map<Long, BigDecimal> bookedQty = new HashMap<>();
        Map<Long, BookingDetail> bookingLines = new HashMap<>();
        for (BookingDetail bd : booking.getDetails()) {
            if (bd.getMaterial() == null || Boolean.TRUE.equals(bd.getIsDeleted())) continue;
            bookedQty.merge(bd.getMaterial().getId(), nz(bd.getQuantity()), BigDecimal::add);
            bookingLines.putIfAbsent(bd.getMaterial().getId(), bd);
        }

        Map<Long, BigDecimal> thisTripQty = new HashMap<>();
        java.util.Set<Long> seenMaterials = new java.util.HashSet<>();
        for (TripDetail d : trip.getDetails()) {
            if (d.getMaterial() == null || d.getMaterial().getId() == null) {
                throw new IllegalArgumentException("Select a material on every trip line.");
            }
            BookingDetail bd = bookingLines.get(d.getMaterial().getId());
            String materialName = bd != null && bd.getMaterial().getName() != null ? bd.getMaterial().getName() : "ID " + d.getMaterial().getId();
            if (bd == null) {
                throw new BusinessValidationException("Material Not On Booking", "TRIP_MATERIAL_NOT_ON_BOOKING",
                        "Material " + materialName + " is not on booking " + booking.getBookingNumber() + ".",
                        "Pick a material from the booking, or add it to the booking first.");
            }
            if (!seenMaterials.add(bd.getMaterial().getId())) {   // one lorry load = one trip: a material appears once per load
                throw new BusinessValidationException("Material Already In This Load", "TRIP_DUPLICATE_MATERIAL",
                        materialName + " is already in this load.", "Each lorry load is its own trip — add another load (trip) instead.");
            }
            if (d.getQuantity() == null || d.getQuantity().signum() <= 0) {
                throw new BusinessValidationException("Invalid Quantity", "TRIP_QUANTITY_INVALID",
                        "Payload quantity for " + materialName + " must be greater than zero.", "Enter the planned payload.");
            }
            if ((d.getLoadedQuantity() != null && d.getLoadedQuantity().signum() < 0)
                    || (d.getDeliveredQuantity() != null && d.getDeliveredQuantity().signum() < 0)) {
                throw new BusinessValidationException("Invalid Weighbridge Quantity", "TRIP_WEIGHT_NEGATIVE",
                        "Loaded and delivered quantity cannot be negative.", "Correct the weighbridge values.");
            }
            if (d.getLoadedQuantity() != null && d.getDeliveredQuantity() != null
                    && d.getDeliveredQuantity().compareTo(d.getLoadedQuantity()) > 0) {
                throw new BusinessValidationException("Delivered More Than Loaded", "TRIP_DELIVERED_EXCEEDS_LOADED",
                        "Delivered quantity for " + materialName + " is more than the loaded quantity.",
                        "Check the weighbridge slips; delivered cannot exceed loaded.");
            }
            d.setMaterial(bd.getMaterial());
            // The trip moves the material in the unit it was booked in (no conversion); clients cannot override it.
            d.setUom(bd.getUom());
            if (d.getRate() == null || d.getRate().signum() <= 0) d.setRate(nz(bd.getRate()));
            if (d.getRoyalty() == null || d.getRoyalty().signum() <= 0) d.setRoyalty(nz(bd.getRoyaltyRate()));
            if (d.getLoadingCharges() == null || d.getLoadingCharges().signum() <= 0) d.setLoadingCharges(nz(bd.getLoadingCharge()));
            if (d.getLoadingCharges().signum() <= 0 && trip.getLoadingLocation() != null
                    && trip.getLoadingLocation().getLoadingCharges() != null && trip.getLoadingLocation().getLoadingCharges().signum() > 0) {
                d.setLoadingCharges(trip.getLoadingLocation().getLoadingCharges());   // booking has no loading rate: use the loading point's
            }
            // Transport: PER_UNIT = booking rate x quantity on the invoice (no amount here); PER_TRIP = a fixed / distance-based
            // amount for this load, defaulting to the booking's rate and editable per trip.
            if ("PER_TRIP".equals(bd.getTransportBasis())) {
                if (d.getTransportAmount() == null) d.setTransportAmount(nz(bd.getTransportRate()));
                if (d.getTransportAmount().signum() < 0) {
                    throw new BusinessValidationException("Invalid Transport Amount", "TRIP_TRANSPORT_NEGATIVE",
                            "Transport amount for " + materialName + " cannot be negative.", "Enter the transport charge for this load.");
                }
            } else {
                d.setTransportAmount(null);
            }
            if (d.getCode() == null) d.setCode("TRIP-LINE");
            if (d.getName() == null) d.setName("Trip Line");
            String basis = billingQuantityPolicy == null ? BillingQuantityPolicy.DELIVERED : billingQuantityPolicy.basis(booking.getCompanyId());
            thisTripQty.merge(bd.getMaterial().getId(), BillingQuantityPolicy.billQty(d, basis), BigDecimal::add);
        }

        assertWithinPayload(trip);
        BigDecimal tolerancePct = tolerancePercent(booking.getCompanyId());
        Map<Long, BigDecimal> alreadyMoved = movedByMaterial(booking.getId(), excludeTripId);

        for (Map.Entry<Long, BigDecimal> e : thisTripQty.entrySet()) {
            BigDecimal booked = bookedQty.getOrDefault(e.getKey(), BigDecimal.ZERO);
            BigDecimal allowed = allowedQuantity(booked, tolerancePct);
            BigDecimal moved = alreadyMoved.getOrDefault(e.getKey(), BigDecimal.ZERO);
            BigDecimal total = moved.add(e.getValue());
            if (total.compareTo(allowed) > 0) {
                BookingDetail line = bookingLines.get(e.getKey());
                String name = line.getMaterial().getName();
                String unit = line.getUom() != null ? " " + OrderUomService.label(line.getUom()) : "";
                BigDecimal remaining = allowed.subtract(moved).max(BigDecimal.ZERO);
                throw new BusinessValidationException("Booking Quantity Exceeded", "TRIP_EXCEEDS_BOOKING_QTY",
                        String.format("%s: booked %s%s, already moved %s%s, this trip %s%s. Only %s%s left on booking %s.",
                                name, booked.toPlainString(), unit, moved.toPlainString(), unit, e.getValue().toPlainString(), unit,
                                remaining.toPlainString(), unit, booking.getBookingNumber()),
                        "Reduce the trip quantity, increase the booking quantity, or set BOOKING_QTY_TOLERANCE_PERCENT in settings.");
            }
        }
    }

    /** BOOKING_QTY_TOLERANCE_PERCENT setting (default 0). */
    private BigDecimal tolerancePercent(Long companyId) {
        return settingService.getByKey("BOOKING_QTY_TOLERANCE_PERCENT", companyId)
                .map(s -> {
                    try { return new BigDecimal(s.getValueData().trim()); } catch (Exception e) { return BigDecimal.ZERO; }
                }).orElse(BigDecimal.ZERO);
    }

    /** Booked quantity plus the tolerance, as used by the trip quantity check. */
    private static BigDecimal allowedQuantity(BigDecimal booked, BigDecimal tolerancePct) {
        return booked.add(booked.multiply(tolerancePct).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP));
    }

    /** Quantity already moved per material by the booking's other active trips (delivered if recorded, else planned). */
    private Map<Long, BigDecimal> movedByMaterial(Long bookingId, Long excludeTripId) {
        Map<Long, BigDecimal> moved = new HashMap<>();
        for (Object[] row : tripRepository.sumQuantityByMaterialForBooking(bookingId, excludeTripId != null ? excludeTripId : -1L)) {
            moved.put(((Number) row[0]).longValue(), new BigDecimal(row[1].toString()));
        }
        return moved;
    }

    /**
     * What a new (or edited) trip can still take from a booking, per material — the same numbers the save check uses,
     * so the trip screen can fill the form from the booking and warn before saving. Read-only.
     * {@code excludeTripId}: the trip being edited (its own quantity is not counted as already moved).
     */
    @Transactional(readOnly = true)
    public Map<String, Object> getBookingTripBalance(Long bookingId, Long excludeTripId) {
        Booking booking = bookingRepository.findById(bookingId)
                .filter(b -> !Boolean.TRUE.equals(b.getIsDeleted()))
                .orElseThrow(() -> new IllegalArgumentException("Booking not found: " + bookingId));
        tenantAccess.assertOwned(booking.getCompanyId());

        BigDecimal tolerancePct = tolerancePercent(booking.getCompanyId());
        Map<Long, BigDecimal> moved = movedByMaterial(booking.getId(), excludeTripId);

        // One row per material (a material is booked in one unit per booking; quantities of repeated lines add up).
        Map<Long, BookingDetail> firstLine = new java.util.LinkedHashMap<>();
        Map<Long, BigDecimal> booked = new HashMap<>();
        for (BookingDetail bd : booking.getDetails()) {
            if (bd.getMaterial() == null || Boolean.TRUE.equals(bd.getIsDeleted())) continue;
            firstLine.putIfAbsent(bd.getMaterial().getId(), bd);
            booked.merge(bd.getMaterial().getId(), nz(bd.getQuantity()), BigDecimal::add);
        }

        List<Map<String, Object>> lines = new ArrayList<>();
        boolean anythingLeft = false;
        for (Map.Entry<Long, BookingDetail> e : firstLine.entrySet()) {
            BookingDetail bd = e.getValue();
            BigDecimal bookedQty = booked.get(e.getKey());
            BigDecimal allowed = allowedQuantity(bookedQty, tolerancePct);
            BigDecimal movedQty = moved.getOrDefault(e.getKey(), BigDecimal.ZERO);
            BigDecimal remaining = allowed.subtract(movedQty).max(BigDecimal.ZERO);
            if (remaining.signum() > 0) anythingLeft = true;
            Map<String, Object> line = new java.util.LinkedHashMap<>();
            line.put("materialId", e.getKey());
            line.put("materialName", bd.getMaterial().getName());
            line.put("materialCode", bd.getMaterial().getCode());
            if (bd.getUom() != null) {
                Map<String, Object> u = new java.util.LinkedHashMap<>();
                u.put("id", bd.getUom().getId());
                u.put("code", bd.getUom().getCode());
                u.put("symbol", bd.getUom().getSymbol());
                u.put("label", OrderUomService.label(bd.getUom()));
                line.put("uom", u);
            }
            line.put("booked", bookedQty);
            line.put("allowed", allowed);
            line.put("moved", movedQty);
            line.put("remaining", remaining);   // may include the over-delivery tolerance (limit for one more trip)
            // Still to dispatch = booked − already on trips (never counts the tolerance): a fully dispatched line has 0.
            line.put("pending", bookedQty.subtract(movedQty).max(BigDecimal.ZERO));
            line.put("transportBasis", bd.getTransportBasis() == null ? "PER_UNIT" : bd.getTransportBasis());
            line.put("rate", nz(bd.getRate()));
            line.put("transportRate", nz(bd.getTransportRate()));
            line.put("royaltyRate", nz(bd.getRoyaltyRate()));
            line.put("loadingCharge", nz(bd.getLoadingCharge()));
            lines.add(line);
        }

        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("bookingId", booking.getId());
        out.put("bookingNumber", booking.getBookingNumber());
        out.put("bookingDate", booking.getBookingDate());
        out.put("status", booking.getStatus());
        out.put("priority", booking.getPriority());
        out.put("remarks", booking.getRemarks());
        if (booking.getCustomer() != null) {
            out.put("customer", Map.of("id", booking.getCustomer().getId(),
                    "name", booking.getCustomer().getName() == null ? "" : booking.getCustomer().getName()));
        }
        if (booking.getDeliverySite() != null) {
            Map<String, Object> site = new java.util.LinkedHashMap<>();
            site.put("id", booking.getDeliverySite().getId());
            site.put("siteName", booking.getDeliverySite().getSiteName());
            site.put("address", booking.getDeliverySite().getAddress());
            out.put("deliverySite", site);
        }
        out.put("tolerancePercent", tolerancePct);
        out.put("canPlanTrips", "APPROVED".equals(booking.getStatus()));
        out.put("anythingLeft", anythingLeft);
        out.put("lines", lines);
        return out;
    }

    private static BigDecimal nz(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    /** Title the trip screen recognises to ask "use this vehicle with the selected driver?" (then resubmits with confirmDriverOverride). */
    public static final String DRIVER_CONFIRM_TITLE = "Different Driver For This Trip";

    /**
     * Vehicle / driver on a trip. Both must belong to the trip's company. The vehicle's Vehicle Master driver is its regular
     * driver, not a restriction: another driver needs the user's confirmation (confirmDriverOverride = true), once per change.
     * The same driver, a vehicle without a regular driver, or an edit that keeps vehicle and driver need no confirmation.
     * Vehicle Master is never changed here. Activity, maintenance and one-trip-at-a-time rules are checked separately.
     */
    private void validateVehicleDriverAssignment(Trip trip, Long previousVehicleId, Long previousDriverId, Boolean confirmed) {
        if (trip == null || trip.getVehicle() == null || trip.getVehicle().getId() == null
                || trip.getDriver() == null || trip.getDriver().getId() == null) {
            return;
        }
        Long vehId = trip.getVehicle().getId();
        Long drvId = trip.getDriver().getId();
        if (operationalGuards != null) {
            operationalGuards.assertBelongsToCompany("vehicles", vehId, trip.getCompanyId(), "Vehicle");
            operationalGuards.assertBelongsToCompany("drivers", drvId, trip.getCompanyId(), "Driver");
        }
        if (vehId.equals(previousVehicleId) && drvId.equals(previousDriverId)) {
            return;   // unchanged on an edit: never re-ask, never rewrite history
        }
        Optional<VehicleDriverAssignment> regular = assignmentRepository.findByVehicleIdAndRemovalDateIsNullAndIsDeletedFalse(vehId);
        if (regular.isEmpty() || regular.get().getDriver() == null || drvId.equals(regular.get().getDriver().getId())) {
            return;
        }
        if (Boolean.TRUE.equals(confirmed)) {
            return;
        }
        String regularName = regular.get().getDriver().getName();
        throw new BusinessValidationException(
                DRIVER_CONFIRM_TITLE,
                "TRIP_DRIVER_NOT_REGULAR",
                "This vehicle is currently assigned to another driver. Do you want to use this vehicle with the selected driver for this trip?",
                "Regular driver: " + (regularName == null ? "another driver" : regularName)
                        + ". Confirming uses the selected driver for this trip only; the vehicle's regular driver does not change.");
    }

    /**
     * Blocks a new use of a vehicle that has an IN_PROGRESS work order.
     * A trip that already references the same vehicle is left unchanged.
     * The vehicle row is locked first so starting maintenance and creating a trip serialize.
     * There is no role bypass.
     */
    private void assertVehicleAvailableForNewTrip(Trip trip, Long alreadyAssignedVehicleId) {
        if (trip == null || trip.getVehicle() == null || trip.getVehicle().getId() == null) {
            return;
        }
        Long vehicleId = trip.getVehicle().getId();
        if (vehicleId.equals(alreadyAssignedVehicleId)) {
            return;
        }
        vehicleRepository.findByIdForUpdate(vehicleId).ifPresent(locked -> {
            if (maintenanceState.isVehicleUnderMaintenance(locked.getId())) {
                throw new BusinessValidationException(
                        "This vehicle is currently under maintenance and cannot be used for a new trip.",
                        "VEHICLE_UNDER_MAINTENANCE",
                        "VEHICLE_UNDER_MAINTENANCE: Vehicle is currently under maintenance and cannot be used for a new trip.",
                        "Complete or cancel the in-progress work order before planning a new trip for this vehicle."
                );
            }
        });
    }

    @Transactional
    public Trip dispatchTrip(Long id, String dispatchedByUsername) {
        Trip trip = tripRepository.findAndLockById(id)
                .orElseThrow(() -> new IllegalArgumentException("Trip not found with ID: " + id));
        tenantAccess.assertOwned(trip.getCompanyId());
        tenantAccess.assertBranchAccess(trip.getBranchId());
        requireStatus(trip, "PLANNED", "dispatched");
        if (trip.getVehicle() == null || trip.getDriver() == null) {
            throw new BusinessValidationException("Vehicle And Driver Required", "TRIP_DISPATCH_UNASSIGNED",
                    "Trip " + trip.getTripNumber() + " needs a vehicle and a driver before dispatch.",
                    "Edit the trip and allocate a vehicle and driver.");
        }
        if (operationalGuards != null) {   // a lorry / driver can be out on only one trip at a time
            operationalGuards.assertFreeToDispatch(trip.getId(), trip.getCompanyId(), trip.getVehicle().getId(), trip.getDriver().getId());
        }
        trip.setStatus("DISPATCHED");
        trip.setUpdatedBy(dispatchedByUsername);

        if (trip.getDetails() != null) {
            for (TripDetail detail : trip.getDetails()) {
                detail.setDispatchTime(LocalDateTime.now());
            }
        }

        Trip saved = tripRepository.save(trip);

        auditService.log(dispatchedByUsername, "TRIP_DISPATCHED", "trips", saved.getId(), null,
                "Dispatched vehicle transit for trip: " + saved.getTripNumber());

        return saved;
    }

    @Transactional
    public Trip completeTrip(Long id, String completedByUsername) {
        Trip trip = tripRepository.findAndLockById(id)
                .orElseThrow(() -> new IllegalArgumentException("Trip not found with ID: " + id));
        tenantAccess.assertOwned(trip.getCompanyId());
        tenantAccess.assertBranchAccess(trip.getBranchId());
        requireStatus(trip, "DISPATCHED", "completed");
        trip.setStatus("COMPLETED");
        trip.setUpdatedBy(completedByUsername);

        if (trip.getDetails() != null) {
            for (TripDetail detail : trip.getDetails()) {
                detail.setArrivalTime(LocalDateTime.now());
            }
        }

        Trip saved = tripRepository.save(trip);
        refreshBookingCompletion(trip.getBooking() != null ? trip.getBooking().getId() : null, completedByUsername);

        auditService.log(completedByUsername, "TRIP_COMPLETED", "trips", saved.getId(), null,
                "Completed customer delivery for trip: " + saved.getTripNumber());

        return saved;
    }

    private void requireStatus(Trip trip, String expected, String action) {
        if (!expected.equalsIgnoreCase(trip.getStatus())) {
            throw new BusinessValidationException("Invalid Trip Status", "TRIP_STATUS_TRANSITION_BLOCKED",
                    "Trip " + trip.getTripNumber() + " is " + trip.getStatus() + " and cannot be " + action + ".",
                    "Trips move PLANNED -> DISPATCHED -> COMPLETED.");
        }
    }

    @Transactional
    public void deleteTrip(Long id, String deletedByUsername) {
        Trip trip = getTripById(id);

        validationService.validateTripDelete(trip);

        trip.setIsDeleted(true);
        trip.setUpdatedBy(deletedByUsername);
        tripRepository.save(trip);

        auditService.log(deletedByUsername, "TRIP_CANCELLED", "trips", trip.getId(), null,
                "Cancelled trip itinerary: " + trip.getTripNumber());
    }

    /** One load may not carry more than the lorry's payload (V90; only lines in the payload's unit are compared). */
    private void assertWithinPayload(Trip trip) {
        if (trip.getVehicle() == null || trip.getVehicle().getId() == null || vehicleRepository == null) return;
        com.transport.erp.model.Vehicle v = vehicleRepository.findById(trip.getVehicle().getId()).orElse(null);
        if (v == null || v.getPayloadCapacity() == null || v.getPayloadCapacity().signum() <= 0 || v.getPayloadUom() == null) return;
        Long unitId = v.getPayloadUom().getId();
        BigDecimal load = BigDecimal.ZERO;
        for (TripDetail d : trip.getDetails()) {
            if (d.getUom() != null && unitId.equals(d.getUom().getId())) load = load.add(nz(d.getQuantity()));
        }
        if (load.compareTo(v.getPayloadCapacity()) > 0) {
            String unit = " " + OrderUomService.label(v.getPayloadUom());
            throw new BusinessValidationException("More Than The Lorry Carries", "TRIP_OVER_PAYLOAD",
                    String.format("%s carries %s%s; this load is %s%s.", v.getCode(), v.getPayloadCapacity().stripTrailingZeros().toPlainString(), unit,
                            load.stripTrailingZeros().toPlainString(), unit),
                    "Reduce this load to the lorry's payload and add another load (trip) for the rest.");
        }
    }

    /** One load (trip) in a "Dispatch loads" request. */
    public record LoadRequest(Long vehicleId, Long driverId, java.time.LocalDate tripDate, Boolean confirmDriverOverride,
                              List<LoadLine> lines, BigDecimal customerPaidBata) {}
    public record LoadLine(Long materialId, BigDecimal quantity, BigDecimal transportAmount) {}

    /**
     * Dispatch loads: one PLANNED trip per lorry load for a booking, all-or-nothing. Every load goes through createTrip, so
     * all rules apply (remaining booking quantity across the loads, payload, one material per load, vehicle / driver checks).
     */
    @Transactional
    public List<Trip> planLoads(Long bookingId, List<LoadRequest> loads, String username) {
        if (bookingId == null) throw new IllegalArgumentException("Choose the booking.");
        if (loads == null || loads.isEmpty()) throw new IllegalArgumentException("Add at least one load.");
        if (loads.size() > 50) throw new IllegalArgumentException("At most 50 loads at a time.");
        List<Trip> created = new java.util.ArrayList<>();
        int n = 0;
        for (LoadRequest l : loads) {
            n++;
            if (l == null || l.vehicleId() == null || l.driverId() == null) throw new IllegalArgumentException("Load " + n + ": choose the lorry and the driver.");
            Trip t = new Trip();
            com.transport.erp.model.Booking b = new com.transport.erp.model.Booking(); b.setId(bookingId); t.setBooking(b);
            com.transport.erp.model.Vehicle v = new com.transport.erp.model.Vehicle(); v.setId(l.vehicleId()); t.setVehicle(v);
            com.transport.erp.model.Driver d = new com.transport.erp.model.Driver(); d.setId(l.driverId()); t.setDriver(d);
            t.setTripDate(l.tripDate());
            t.setConfirmDriverOverride(l.confirmDriverOverride());
            t.setCustomerPaidBata(l.customerPaidBata());
            List<TripDetail> details = new java.util.ArrayList<>();
            for (LoadLine ln : l.lines() == null ? List.<LoadLine>of() : l.lines()) {
                TripDetail td = new TripDetail();
                com.transport.erp.model.Material m = new com.transport.erp.model.Material(); m.setId(ln.materialId()); td.setMaterial(m);
                td.setQuantity(ln.quantity());
                td.setTransportAmount(ln.transportAmount());
                details.add(td);
            }
            t.setDetails(details);
            try {
                created.add(createTrip(t, username));
            } catch (BusinessValidationException e) {
                throw new BusinessValidationException(e.getTitle(), e.getErrorCode(), "Load " + n + ": " + e.getMessage(), e.getUserAction());
            }
        }
        return created;
    }

    /** Customer-paid driver bata: empty or 0 = none; never negative; at most 2 decimals. */
    private static BigDecimal checkBata(BigDecimal v) {
        if (v == null || v.signum() == 0) return null;
        if (v.signum() < 0) throw new BusinessValidationException("Invalid Driver Bata", "TRIP_BATA_NEGATIVE",
                "Driver bata paid by the customer cannot be negative.", "Enter the amount the customer pays the driver, or leave it empty.");
        if (v.stripTrailingZeros().scale() > 2) throw new BusinessValidationException("Invalid Driver Bata", "TRIP_BATA_DECIMALS",
                "Driver bata can have at most 2 decimals.", "Enter rupees and paise only.");
        return v.setScale(2, java.math.RoundingMode.UNNECESSARY);
    }

    /** Changing it after the trip is on an active invoice would make the printed invoice disagree with the trip. */
    private void setCustomerPaidBata(Trip existing, BigDecimal incoming) {
        BigDecimal v = checkBata(incoming);
        BigDecimal cur = existing.getCustomerPaidBata();
        boolean same = (v == null && cur == null) || (v != null && cur != null && v.compareTo(cur) == 0);
        if (same) return;
        if (jdbc != null && !jdbc.queryForList("""
                SELECT si.invoice_number FROM sales_invoice_details d JOIN sales_invoices si ON si.id = d.invoice_id
                 WHERE d.trip_id = :t AND d.is_deleted = false AND si.is_deleted = false AND si.status <> 'CANCELLED' LIMIT 1""",
                new org.springframework.jdbc.core.namedparam.MapSqlParameterSource("t", existing.getId()), String.class).isEmpty()) {
            throw new BusinessValidationException("Trip Already Invoiced", "TRIP_BATA_INVOICED",
                    "This trip is on an invoice, so its customer-paid driver bata cannot change.", "Cancel the invoice first, or leave the amount as it is.");
        }
        existing.setCustomerPaidBata(v);
    }

    @Autowired(required = false)
    private org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate jdbc;
}
