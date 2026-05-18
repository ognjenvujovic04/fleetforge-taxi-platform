package com.ognjen.fleetforge.utils;

import com.ognjen.fleetforge.model.GeoPoint;

/**
 * Forward azimuth in degrees (0 = north, clockwise).
 */
public final class BearingUtil {

    private BearingUtil() {
    }

    public static double computeAzimuth(GeoPoint from, GeoPoint to) {
        double lat1 = Math.toRadians(from.getLatitude());
        double lat2 = Math.toRadians(to.getLatitude());
        double dLon = Math.toRadians(to.getLongitude() - from.getLongitude());

        double y = Math.sin(dLon) * Math.cos(lat2);
        double x = Math.cos(lat1) * Math.sin(lat2)
                - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

        double bearing = Math.toDegrees(Math.atan2(y, x));
        return (bearing + 360) % 360;
    }
}
