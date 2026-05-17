package com.team18.FleetForge.util;

import com.team18.FleetForge.model.ride.GeoPoint;

public final class LocationUtils {

    private LocationUtils() {
    }

    /**
     * Forward azimuth in degrees, 0 = north, clockwise.
     */
    public static double computeAzimuth(GeoPoint from, GeoPoint to) {
        double lat1 = Math.toRadians(from.getLatitude());
        double lat2 = Math.toRadians(to.getLatitude());
        double deltaLng = Math.toRadians(to.getLongitude() - from.getLongitude());

        double y = Math.sin(deltaLng) * Math.cos(lat2);
        double x = Math.cos(lat1) * Math.sin(lat2)
                - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLng);

        double bearing = Math.toDegrees(Math.atan2(y, x));
        return (bearing + 360.0) % 360.0;
    }
}
