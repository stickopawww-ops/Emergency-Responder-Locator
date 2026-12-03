package com.cebu.emergency;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface ResponderRepository
        extends JpaRepository<Responder, Long> {

    Optional<Responder> findByPhone(String phone);

    Optional<Responder> findByPhoneAndActiveTrue(String phone);

    boolean existsByPhone(String phone);

    List<Responder> findByActiveTrueOrderByIdAsc();

    List<Responder> findByActiveTrueAndApprovalStatusOrderByIdAsc(String approvalStatus);

    List<Responder> findAllByOrderByIdAsc();
    

    boolean existsByUnitName(String unitName);

}