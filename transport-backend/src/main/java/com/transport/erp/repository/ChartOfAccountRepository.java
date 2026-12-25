package com.transport.erp.repository;

import com.transport.erp.model.ChartOfAccount;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface ChartOfAccountRepository extends JpaRepository<ChartOfAccount, Long> {
    Optional<ChartOfAccount> findByAccountCodeAndIsDeletedFalse(String accountCode);

    Optional<ChartOfAccount> findByCompanyIdAndAccountCodeAndIsDeletedFalse(Long companyId, String accountCode);

    Page<ChartOfAccount> findByCompanyIdAndIsDeletedFalse(Long companyId, Pageable pageable);

    List<ChartOfAccount> findByCompanyIdAndIsDeletedFalseOrderByAccountCodeAsc(Long companyId);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("SELECT a FROM ChartOfAccount a WHERE a.id = :id AND (a.isDeleted IS NULL OR a.isDeleted = false)")
    Optional<ChartOfAccount> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Long id);

    boolean existsByCompanyId(Long companyId);
}
