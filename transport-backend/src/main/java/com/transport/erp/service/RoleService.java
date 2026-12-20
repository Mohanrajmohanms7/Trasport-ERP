package com.transport.erp.service;

import com.transport.erp.model.AppRole;
import com.transport.erp.repository.AppRoleRepository;
import org.springframework.beans.factory.annotation.Autowired;
import com.transport.erp.security.TenantAccessService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.List;

@Service
public class RoleService {

    @Autowired
    private com.transport.erp.repository.AppRoleRepository roleRepository;

    @Autowired
    private com.transport.erp.repository.AppUserRepository userRepository;

    private static final java.util.Set<String> PROTECTED_ROLE_CODES = java.util.Set.of("SUPER_ADMIN", "COMPANY_ADMIN", "DRIVER");

    @Autowired
    private TenantAccessService tenantAccess;

    @Autowired
    private AuditService auditService;

    public List<AppRole> getRoles() {
        return roleRepository.findAll().stream()
                .filter(r -> !r.getIsDeleted())
                .toList();
    }

    /** A tenant sees its own roles plus global roles (never SUPER_ADMIN); only a super admin sees everything. */
    public List<AppRole> getRoles(Long companyId) {
        if (companyId == null && tenantAccess.isSuperAdmin()) {
            return getRoles();
        }
        Long cid = tenantAccess.resolveCompanyId(companyId);
        boolean superAdmin = tenantAccess.isSuperAdmin();
        return roleRepository.findAll().stream()
                .filter(r -> !Boolean.TRUE.equals(r.getIsDeleted()))
                .filter(r -> cid.equals(r.getCompanyId()) || (r.getCompanyId() == null && (superAdmin || !"SUPER_ADMIN".equals(r.getCode()))))
                .toList();
    }

    public AppRole getRoleById(Long id) {
        AppRole role = roleRepository.findById(id)
                .filter(r -> !Boolean.TRUE.equals(r.getIsDeleted()))
                .orElseThrow(() -> new IllegalArgumentException("Role not found with id: " + id));
        if (role.getCompanyId() != null) {
            tenantAccess.assertOwned(role.getCompanyId());
        } else if (!tenantAccess.isSuperAdmin()) {
            throw new org.springframework.security.access.AccessDeniedException("Access denied to system role");
        }
        return role;
    }

    @Transactional
    public AppRole createRole(AppRole role, String createdByUsername) {
        // Tenants create roles only in their own company, and never a reserved platform code.
        if (!tenantAccess.isSuperAdmin()) {
            role.setCompanyId(tenantAccess.resolveCompanyId(null));
            if (role.getCode() == null || "SUPER_ADMIN".equalsIgnoreCase(role.getCode().trim())) {
                throw new IllegalArgumentException("Role code SUPER_ADMIN is reserved for the platform.");
            }
        }
        if (role.getCode() != null) role.setCode(role.getCode().trim().toUpperCase());
        boolean codeTaken = role.getCompanyId() == null
                ? roleRepository.findAllByCodeAndIsDeletedFalse(role.getCode()).stream()
                    .anyMatch(r -> r.getCompanyId() == null)
                : roleRepository.findByCodeAndCompanyIdAndIsDeletedFalse(role.getCode(), role.getCompanyId()).isPresent();
        if (codeTaken) {
            throw new IllegalArgumentException("Role code/name is already taken: " + role.getCode());
        }

        role.setIsDeleted(false);
        role.setCreatedBy(createdByUsername);
        role.setUpdatedBy(createdByUsername);

        AppRole savedRole = roleRepository.save(role);

        // Audit log
        auditService.log(createdByUsername, "ROLE_CREATED", "app_roles", savedRole.getId(), null,
                "Created role: " + savedRole.getCode());

        return savedRole;
    }

    @Transactional
    public AppRole updateRole(Long id, AppRole roleDetails, String updatedByUsername) {
        AppRole existingRole = getRoleById(id);

        if (PROTECTED_ROLE_CODES.contains(existingRole.getCode())
                && roleDetails.getStatus() != null
                && !"ACTIVE".equalsIgnoreCase(roleDetails.getStatus())) {
            throw new com.transport.erp.exception.BusinessValidationException(
                    "Core Role Protected",
                    "ROLE_PROTECTED",
                    "The " + existingRole.getCode() + " role cannot be deactivated.",
                    "Keep core system roles active.");
        }

        existingRole.setName(roleDetails.getName());
        existingRole.setDescription(roleDetails.getDescription());
        if (roleDetails.getStatus() != null && !roleDetails.getStatus().isBlank()) {
            existingRole.setStatus(roleDetails.getStatus());
        }
        if (roleDetails.getPermissions() != null) {
            existingRole.setPermissions(roleDetails.getPermissions());
        }
        existingRole.setUpdatedBy(updatedByUsername);

        AppRole updatedRole = roleRepository.save(existingRole);

        // Audit log
        auditService.log(updatedByUsername, "ROLE_UPDATED", "app_roles", updatedRole.getId(), null,
                "Updated role: " + updatedRole.getCode());

        return updatedRole;
    }

    @Transactional
    public void deleteRole(Long id, String deletedByUsername) {
        AppRole role = getRoleById(id);
        if (PROTECTED_ROLE_CODES.contains(role.getCode())) {
            throw new com.transport.erp.exception.BusinessValidationException(
                    "Core Role Protected",
                    "ROLE_PROTECTED",
                    "The " + role.getCode() + " role cannot be deleted.",
                    "Core roles are required for access control and logins.");
        }
        long assignedUsers = userRepository.countActiveUsersByRoleId(role.getId());
        if (assignedUsers > 0) {
            throw new com.transport.erp.exception.BusinessValidationException(
                    "Role In Use",
                    "ROLE_IN_USE",
                    assignedUsers + " user(s) are still assigned to " + role.getCode() + ".",
                    "Reassign those users to another role before deleting this role.");
        }
        role.setIsDeleted(true);
        role.setUpdatedBy(deletedByUsername);
        roleRepository.save(role);

        // Audit log
        auditService.log(deletedByUsername, "ROLE_DELETED", "app_roles", role.getId(), null,
                "Soft deleted role: " + role.getCode());
    }
}
