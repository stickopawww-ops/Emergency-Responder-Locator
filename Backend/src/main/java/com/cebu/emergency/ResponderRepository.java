package com.cebu.emergency;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ResponderRepository extends JpaRepository<Responder, Long> {
    Optional<Responder> findByPhone(String phone);
    Optional<Responder> findByPhoneAndActiveTrue(String phone);
    boolean existsByPhone(String phone);
<<<<<<< HEAD
    List<Responder> findAllByOrderByIdAsc();
=======
    boolean existsByUnitName(String unitName);
>>>>>>> ede7a1c0828b5727c7481f5e1fac63791f3add87
    List<Responder> findByActiveTrueOrderByIdAsc();
    List<Responder> findByActiveTrueAndApprovalStatusOrderByIdAsc(String approvalStatus);
}
