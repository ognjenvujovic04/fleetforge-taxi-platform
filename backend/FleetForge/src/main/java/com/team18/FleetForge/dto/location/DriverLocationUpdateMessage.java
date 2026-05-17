package com.team18.FleetForge.dto.location;

import com.team18.FleetForge.model.ride.GeoPoint;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DriverLocationUpdateMessage {

    @NotNull(message = "Current location is required")
    @Valid
    private GeoPoint currentLocation;
}
