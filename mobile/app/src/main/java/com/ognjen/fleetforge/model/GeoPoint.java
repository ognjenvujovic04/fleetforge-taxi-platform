package com.ognjen.fleetforge.model;

public class GeoPoint {
    private double latitude;
    private double longitude;
    private Double azimuth;

    public GeoPoint() {
    }

    public GeoPoint(double latitude, double longitude) {
        this.latitude = latitude;
        this.longitude = longitude;
    }

    public GeoPoint(double latitude, double longitude, Double azimuth) {
        this.latitude = latitude;
        this.longitude = longitude;
        this.azimuth = azimuth;
    }

    public double getLatitude() {
        return latitude;
    }

    public void setLatitude(double latitude) {
        this.latitude = latitude;
    }

    public double getLongitude() {
        return longitude;
    }

    public void setLongitude(double longitude) {
        this.longitude = longitude;
    }

    public Double getAzimuth() {
        return azimuth;
    }

    public void setAzimuth(Double azimuth) {
        this.azimuth = azimuth;
    }
}