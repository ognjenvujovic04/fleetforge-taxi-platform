package com.team18.FleetForge.controller.location;

import com.team18.FleetForge.dto.location.DriverLocationUpdateMessage;
import com.team18.FleetForge.model.enums.Role;
import com.team18.FleetForge.model.users.User;
import com.team18.FleetForge.service.location.LocationBroadcastService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;

@Controller
@RequiredArgsConstructor
public class LocationWebSocketController {

    private final LocationBroadcastService locationBroadcastService;

    @MessageMapping("/location/driver-update")
    public void updateDriverLocation(
            @Valid @Payload DriverLocationUpdateMessage message,
            Authentication authentication
    ) {
        User driver = (User) authentication.getPrincipal();

        if (driver.getRole() != Role.ROLE_DRIVER) {
            throw new IllegalArgumentException("Only drivers can publish location updates");
        }

        locationBroadcastService.broadcastDriverLocation(driver.getId(), message);
    }
}
