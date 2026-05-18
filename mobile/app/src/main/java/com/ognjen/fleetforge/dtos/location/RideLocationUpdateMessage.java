package com.ognjen.fleetforge.dtos.location;

import com.ognjen.fleetforge.model.GeoPoint;

import java.time.LocalDateTime;

public class RideLocationUpdateMessage {
    private Long rideId;
    private GeoPoint currentLocation;
    private LocalDateTime updatedAt;

    public Long getRideId() {
        return rideId;
    }

    public void setRideId(Long rideId) {
        this.rideId = rideId;
    }

    public GeoPoint getCurrentLocation() {
        return currentLocation;
    }

    public void setCurrentLocation(GeoPoint currentLocation) {
        this.currentLocation = currentLocation;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(LocalDateTime updatedAt) {
        this.updatedAt = updatedAt;
    }
}
