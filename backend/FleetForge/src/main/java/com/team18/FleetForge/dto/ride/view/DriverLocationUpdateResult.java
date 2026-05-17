package com.team18.FleetForge.dto.ride.view;

import com.team18.FleetForge.model.ride.GeoPoint;
import lombok.Builder;
import lombok.Value;

import java.time.LocalDateTime;

@Value
@Builder
public class DriverLocationUpdateResult {
    Long rideId;
    Long driverId;
    GeoPoint currentLocation;
    LocalDateTime updatedAt;
}
