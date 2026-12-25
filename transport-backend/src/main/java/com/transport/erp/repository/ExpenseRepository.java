package com.transport.erp.repository;

import com.transport.erp.model.Expense;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;

@Repository
public interface ExpenseRepository extends JpaRepository<Expense, Long> {
    Optional<Expense> findByExpenseNumberAndIsDeletedFalse(String expenseNumber);
    Optional<Expense> findFirstByAttachmentPathContainingAndIsDeletedFalse(String attachmentPath);

    Page<Expense> findByCompanyIdAndIsDeletedFalse(Long companyId, Pageable pageable);

    Page<Expense> findByCompanyIdAndIsDeletedFalseAndStatus(Long companyId, String status, Pageable pageable);

    @Query("""
            SELECT COALESCE(SUM(e.totalAmount), 0) FROM Expense e
            WHERE e.companyId = :companyId AND e.isDeleted = false
              AND e.expenseDate BETWEEN :from AND :to
              AND e.status <> 'CANCELLED'
            """)
    BigDecimal sumTotalAmountByCompanyAndDateRange(@Param("companyId") Long companyId,
                                                   @Param("from") LocalDate from,
                                                   @Param("to") LocalDate to);

    long countByVehicleIdAndIsDeletedFalse(Long vehicleId);

    long countByDriverIdAndIsDeletedFalse(Long driverId);

    long countByTripIdAndIsDeletedFalse(Long tripId);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM Expense e WHERE e.id = :id AND e.isDeleted = false")
    Optional<Expense> findAndLockById(@Param("id") Long id);

    /** Driver bata paid through approved/paid expenses in a date range. */
    @Query("""
            SELECT COALESCE(SUM(COALESCE(e.totalAmount, e.amount)), 0) FROM Expense e
            WHERE e.driver.id = :driverId AND e.isDeleted = false AND e.category = 'DRIVER_BATA'
              AND e.companyId = (SELECT d.companyId FROM Driver d WHERE d.id = :driverId)
              AND e.status IN ('APPROVED', 'PAID') AND e.expenseDate BETWEEN :fromDate AND :toDate
            """)
    BigDecimal sumDriverBata(@Param("driverId") Long driverId, @Param("fromDate") LocalDate fromDate, @Param("toDate") LocalDate toDate);

    /** Lists: one company, optional branch (null = all branches) and optional status. */
    @org.springframework.data.jpa.repository.Query("SELECT e FROM Expense e WHERE e.companyId = :companyId AND e.isDeleted = false "
            + "AND (:branchId IS NULL OR e.branchId = :branchId) AND (:status IS NULL OR e.status = :status)")
    org.springframework.data.domain.Page<com.transport.erp.model.Expense> findForList(
            @org.springframework.data.repository.query.Param("companyId") Long companyId,
            @org.springframework.data.repository.query.Param("branchId") Long branchId,
            @org.springframework.data.repository.query.Param("status") String status,
            org.springframework.data.domain.Pageable pageable);
}
