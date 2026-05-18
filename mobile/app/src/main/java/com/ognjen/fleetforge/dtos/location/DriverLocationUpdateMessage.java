package com.ognjen.fleetforge.dtos.location;

import com.ognjen.fleetforge.model.GeoPoint;

public class DriverLocationUpdateMessage {
    private GeoPoint currentLocation;

    public DriverLocationUpdateMessage() {
    }

    public DriverLocationUpdateMessage(GeoPoint currentLocation) {
        this.currentLocation = currentLocation;
    }

    public GeoPoint getCurrentLocation() {
        return currentLocation;
    }

    public void setCurrentLocation(GeoPoint currentLocation) {
        this.currentLocation = currentLocation;
    }
}
