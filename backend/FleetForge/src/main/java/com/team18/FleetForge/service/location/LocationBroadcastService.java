package com.team18.FleetForge.service.location;

import com.team18.FleetForge.dto.location.DriverLocationUpdateMessage;
import com.team18.FleetForge.dto.location.RideLocationUpdateMessage;
import com.team18.FleetForge.dto.ride.view.DriverLocationUpdateRequestDTO;
import com.team18.FleetForge.dto.ride.view.DriverLocationUpdateResult;
import com.team18.FleetForge.dto.vehicle.VehicleLocationDTO;
import com.team18.FleetForge.service.rides.RideTrackingService;
import com.team18.FleetForge.service.vehicles.VehicleService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.util.Optional;

@Service
@RequiredArgsConstructor
@Slf4j
public class LocationBroadcastService {

    private final RideTrackingService rideTrackingService;
    private final VehicleService vehicleService;
    private final SimpMessagingTemplate messagingTemplate;

    public void broadcastDriverLocation(Long driverId, DriverLocationUpdateMessage message) {
        DriverLocationUpdateRequestDTO request = DriverLocationUpdateRequestDTO.builder()
                .currentLocation(message.getCurrentLocation())
                .build();

        DriverLocationUpdateResult result = rideTrackingService.persistDriverLocation(driverId, request);

        RideLocationUpdateMessage rideUpdate = RideLocationUpdateMessage.builder()
                .rideId(result.getRideId())
                .currentLocation(result.getCurrentLocation())
                .updatedAt(result.getUpdatedAt())
                .build();

        messagingTemplate.convertAndSend(
                "/topic/rides/" + result.getRideId() + "/location",
                rideUpdate
        );

        Optional<VehicleLocationDTO> fleetUpdate =
                vehicleService.getActiveVehicleLocationForDriver(result.getDriverId());

        fleetUpdate.ifPresent(dto ->
                messagingTemplate.convertAndSend("/topic/fleet/vehicles", dto)
        );

        log.debug(
                "Broadcast location for driver {} on ride {} and fleet topic",
                result.getDriverId(),
                result.getRideId()
        );
    }
}
