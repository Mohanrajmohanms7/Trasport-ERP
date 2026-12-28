package com.transport.erp.controller;

import com.transport.erp.dto.ApiResponse;
import com.transport.erp.dto.QuickTripDTO;
import com.transport.erp.service.QuickTripService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/** Single-entry Quick Trip workflow (Booking -> Trip -> optional Fuel/Bata/Invoice/Receipt). */
@RestController
@RequestMapping("/api/v1/quick-trips")
@CrossOrigin(origins = "*")
public class QuickTripController {

    @Autowired private QuickTripService quickTripService;

    @PostMapping
    public ApiResponse<QuickTripDTO.Response> submit(@RequestBody QuickTripDTO.Request request, Authentication auth) {
        QuickTripDTO.Response res = quickTripService.submit(request, auth.getName());
        return ApiResponse.success(res, "Quick Trip completed");
    }
}
