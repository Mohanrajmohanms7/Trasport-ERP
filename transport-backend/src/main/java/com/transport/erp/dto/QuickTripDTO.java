package com.transport.erp.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Single-entry daily workflow: creates Booking, Trip, optional Fuel/Bata, Invoice and Receipt in one step. */
public final class QuickTripDTO {
    private QuickTripDTO() {}

    public record Request(
            Long customerId,
            Long deliverySiteId,
            Long materialId,
            Long quarryId,
            Long uomId,
            BigDecimal quantity,
            BigDecimal deliveredQuantity,
            BigDecimal loadedQuantity,
            Long vehicleId,
            Long driverId,
            Boolean confirmDriverOverride,
            LocalDate tripDate,
            BigDecimal rate,
            String transportBasis,     // PER_TRIP (default) or PER_UNIT
            BigDecimal transportAmount,
            BigDecimal loadingCharge,
            BigDecimal royaltyRate,
            BigDecimal gstPercentage,
            // Optional fuel
            BigDecimal dieselLitres,
            BigDecimal dieselAmount,
            String fuelStation,
            String fuelPaymentMethod,
            // Optional driver bata
            BigDecimal bataAmount,
            Boolean bataPaidByCustomer,
            String bataPaymentMethod,
            // Optional payment
            BigDecimal paymentAmount,
            String paymentMethod,
            String paymentReference,
            // SAVE (planned/dispatched) | COMPLETE (default) | BILL (complete + invoice + optional receipt)
            String mode,
            String remarks
    ) {}

    public record Response(
            Long bookingId,
            String bookingNumber,
            Long tripId,
            String tripNumber,
            String tripStatus,
            Long fuelEntryId,
            String fuelEntryNumber,
            Long expenseId,
            String expenseNumber,
            Long invoiceId,
            String invoiceNumber,
            String invoiceStatus,
            BigDecimal invoiceNetAmount,
            Long receiptId,
            String receiptNumber,
            String receiptStatus,
            List<String> stepsCompleted
    ) {}
}
