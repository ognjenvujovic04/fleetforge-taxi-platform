package com.team18.FleetForge.dto.location;

import com.team18.FleetForge.model.ride.GeoPoint;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class RideLocationUpdateMessage {

    private Long rideId;
    private GeoPoint currentLocation;
    private LocalDateTime updatedAt;
}
